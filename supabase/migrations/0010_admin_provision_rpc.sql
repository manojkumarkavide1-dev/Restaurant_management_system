-- ============================================================================
-- 0010_admin_provision_rpc.sql
-- Secure SECURITY DEFINER RPC to provision delivery agents & staff profiles
-- when Edge Functions are not deployed, enforcing strict Super Admin / Admin checks.
-- ============================================================================

create or replace function public.admin_provision_staff_or_agent(
  p_email text,
  p_full_name text,
  p_mobile text default null,
  p_role public.app_role default 'delivery_agent',
  p_designation text default null,
  p_shift_name text default 'General',
  p_vehicle_type text default 'bike',
  p_vehicle_registration text default ''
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
  v_emp_code text;
begin
  if v_actor_id is null then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required');
  end if;

  if not v_is_super_admin and not (v_is_admin and p_role = 'delivery_agent') then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Only Super Admin can manage general staff roles');
  end if;

  if v_clean_email = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'message', 'Email is required');
  end if;

  select * into v_user
  from auth.users
  where lower(email) = v_clean_email
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'USER_NOT_FOUND', 'message', 'Auth user does not exist yet');
  end if;

  insert into public.profiles (id, full_name, mobile, email, is_active)
  values (
    v_user.id,
    coalesce(nullif(v_clean_name, ''), split_part(v_clean_email, '@', 1)),
    nullif(trim(coalesce(p_mobile, '')), ''),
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
      coalesce(nullif(v_clean_name, ''), split_part(v_clean_email, '@', 1)),
      coalesce(nullif(trim(coalesce(p_mobile, '')), ''), ''),
      v_user.email,
      case when p_vehicle_type in ('bike', 'scooter', 'car', 'bicycle') then p_vehicle_type else 'bike' end,
      trim(coalesce(p_vehicle_registration, '')),
      true,
      true
    )
    on conflict (user_id) do update
    set
      full_name = excluded.full_name,
      mobile = coalesce(nullif(excluded.mobile, ''), public.delivery_agents.mobile),
      email = excluded.email,
      vehicle_type = excluded.vehicle_type,
      vehicle_registration = excluded.vehicle_registration,
      is_active = true,
      is_available = true;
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
    'email_confirmed', (v_user.email_confirmed_at is not null)
  );
end;
$$;

grant execute on function public.admin_provision_staff_or_agent(text, text, text, public.app_role, text, text, text, text) to authenticated;
