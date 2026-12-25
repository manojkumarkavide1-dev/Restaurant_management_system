-- ============================================================================
-- 0011_multi_agents_and_delete_orders.sql
-- 1. Allow adding multiple delivery agents cleanly (unique email check,
--    nullable user_id for dispatch-only fleet when Auth email limits apply).
-- 2. Update assign_delivery_agent to skip notification when user_id is null.
-- 3. Add delete_closed_order RPC so Admins/Super Admins can delete
--    delivered, completed, picked_up, or cancelled orders safely with audit logs.
-- ============================================================================

alter table public.delivery_agents alter column user_id drop not null;

create or replace function public.assign_delivery_agent(
  p_order_id uuid,
  p_agent_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_agent public.delivery_agents%rowtype;
begin
  if not public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]) then
    raise exception 'Unauthorized to assign delivery agent';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.order_type <> 'delivery' then
    raise exception 'Only delivery orders can be assigned to a delivery agent';
  end if;

  select * into v_agent from public.delivery_agents where id = p_agent_id and is_active = true;
  if not found then
    raise exception 'Delivery agent is inactive or not found';
  end if;

  insert into public.delivery_assignments (order_id, agent_id, assigned_by, status, assigned_at)
  values (p_order_id, p_agent_id, v_actor_id, 'assigned', now())
  on conflict (order_id)
  do update set
    agent_id = p_agent_id,
    assigned_by = v_actor_id,
    status = 'assigned',
    assigned_at = now(),
    accepted_at = null,
    picked_up_at = null,
    delivered_at = null;

  if v_agent.user_id is not null then
    insert into public.notifications (recipient_user_id, title, message, link, metadata)
    values (
      v_agent.user_id,
      'New Delivery Assigned: ' || v_order.order_number,
      'Pickup Token ' || v_order.token_number || ' • Total ' || v_order.total_amount,
      '/agent',
      jsonb_build_object('order_id', p_order_id)
    );
  end if;
end;
$$;

drop function if exists public.admin_provision_staff_or_agent(
  text, text, text, public.app_role, text, text, text, text
);

create or replace function public.admin_provision_staff_or_agent(
  p_email text,
  p_full_name text,
  p_mobile text default null,
  p_role public.app_role default 'delivery_agent',
  p_designation text default null,
  p_shift_name text default 'General',
  p_vehicle_type text default 'bike',
  p_vehicle_registration text default '',
  p_allow_without_login boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_is_super_admin boolean := public.has_role('super_admin');
  v_is_admin boolean := public.has_any_role(array['super_admin', 'admin']::public.app_role[]);
  v_user auth.users%rowtype;
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_clean_mobile text := trim(coalesce(p_mobile, ''));
  v_vehicle text := case when p_vehicle_type in ('bike', 'scooter', 'car', 'bicycle') then p_vehicle_type else 'bike' end;
  v_emp_code text;
  v_agent_id uuid;
begin
  if v_actor_id is null then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required');
  end if;

  if not v_is_super_admin and not (v_is_admin and p_role = 'delivery_agent') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Only Super Admin can manage general staff roles');
  end if;

  if v_clean_name = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'message', 'Full name is required');
  end if;

  if p_role = 'delivery_agent' and v_clean_email <> '' and exists (
    select 1 from public.delivery_agents da where lower(da.email) = v_clean_email
  ) then
    return jsonb_build_object(
      'ok', false,
      'code', 'AGENT_EXISTS',
      'message', 'A delivery agent with this email already exists. Use a different email to add another agent.'
    );
  end if;

  if v_clean_email <> '' then
    select * into v_user
    from auth.users
    where lower(email) = v_clean_email
    order by created_at desc
    limit 1;
  end if;

  if v_clean_email = '' or v_user.id is null then
    if p_role = 'delivery_agent' and p_allow_without_login then
      insert into public.delivery_agents (
        user_id, full_name, mobile, email, vehicle_type, vehicle_registration, is_active, is_available
      ) values (
        null,
        v_clean_name,
        v_clean_mobile,
        v_clean_email,
        v_vehicle,
        trim(coalesce(p_vehicle_registration, '')),
        true,
        true
      )
      returning id into v_agent_id;

      perform public.write_audit_log(
        'delivery_agent_created_dispatch',
        'delivery_agents',
        v_agent_id::text,
        null,
        jsonb_build_object('email', v_clean_email, 'full_name', v_clean_name, 'mobile', v_clean_mobile)
      );

      return jsonb_build_object(
        'ok', true,
        'user_id', v_agent_id,
        'email_confirmed', false,
        'dispatch_only', true
      );
    end if;

    if v_clean_email = '' then
      return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'message', 'Email is required');
    end if;

    return jsonb_build_object('ok', false, 'code', 'USER_NOT_FOUND', 'message', 'Auth user does not exist yet');
  end if;

  if p_role = 'delivery_agent' and exists (
    select 1 from public.delivery_agents da where da.user_id = v_user.id
  ) then
    return jsonb_build_object(
      'ok', false,
      'code', 'AGENT_EXISTS',
      'message', 'A delivery agent with this account already exists. Use a different email to add another agent.'
    );
  end if;

  insert into public.profiles (id, full_name, mobile, email, is_active)
  values (
    v_user.id,
    coalesce(nullif(v_clean_name, ''), split_part(v_clean_email, '@', 1)),
    nullif(v_clean_mobile, ''),
    v_user.email,
    true
  )
  on conflict (id) do update
  set
    full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name),
    mobile = coalesce(excluded.mobile, public.profiles.mobile),
    is_active = true;

  insert into public.user_roles (user_id, role, assigned_by)
  values (v_user.id, p_role, v_actor_id)
  on conflict (user_id, role) do nothing;

  if p_role = 'delivery_agent' then
    insert into public.delivery_agents (
      user_id, full_name, mobile, email, vehicle_type, vehicle_registration, is_active, is_available
    ) values (
      v_user.id,
      v_clean_name,
      v_clean_mobile,
      v_user.email,
      v_vehicle,
      trim(coalesce(p_vehicle_registration, '')),
      true,
      true
    )
    returning id into v_agent_id;
  else
    v_emp_code := 'EMP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    insert into public.staff (user_id, employee_code, designation, shift_name, is_active, created_by)
    values (
      v_user.id,
      v_emp_code,
      coalesce(nullif(trim(coalesce(p_designation, '')), ''), p_role::text),
      coalesce(nullif(trim(coalesce(p_shift_name, '')), ''), 'General'),
      true,
      v_actor_id
    )
    on conflict (user_id) do update
    set
      designation = excluded.designation,
      shift_name = excluded.shift_name,
      is_active = true;
  end if;

  perform public.write_audit_log(
    'staff_created',
    'user_roles',
    v_user.id::text,
    null,
    jsonb_build_object('email', v_user.email, 'role', p_role::text, 'full_name', v_clean_name)
  );

  return jsonb_build_object(
    'ok', true,
    'user_id', v_user.id,
    'email_confirmed', (v_user.email_confirmed_at is not null),
    'dispatch_only', false
  );
end;
$$;

grant execute on function public.admin_provision_staff_or_agent(
  text, text, text, public.app_role, text, text, text, text, boolean
) to authenticated;

create or replace function public.delete_closed_order(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'Unauthorized: only Admin or Super Admin can delete orders';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.order_status not in ('delivered', 'completed', 'picked_up', 'cancelled') then
    raise exception 'Only delivered, completed, picked up, or cancelled orders can be deleted';
  end if;

  if v_order.table_id is not null then
    update public.restaurant_tables set status = 'available' where id = v_order.table_id;
  end if;

  perform public.write_audit_log(
    'order_deleted',
    'orders',
    v_order.id::text,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'order_status', v_order.order_status::text,
      'order_type', v_order.order_type::text,
      'total_amount', v_order.total_amount
    ),
    null
  );

  delete from public.orders where id = p_order_id;

  return jsonb_build_object('deleted', true, 'order_number', v_order.order_number);
end;
$$;

grant execute on function public.delete_closed_order(uuid) to authenticated;
