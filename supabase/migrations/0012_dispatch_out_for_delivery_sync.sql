-- ============================================================================
-- 0012_dispatch_out_for_delivery_sync.sql
-- 1. Assigning a delivery agent automatically marks the delivery order as
--    'out_for_delivery', syncs assignment/kitchen status, records history, and
--    notifies the customer & agent.
-- 2. Kitchen completion on a delivery order keeps order_status at 'ready'
--    (or later dispatch status) instead of prematurely marking it 'completed'.
-- 3. Staff transition to 'delivered' also syncs delivery_assignments.
-- ============================================================================

create or replace function public.update_kitchen_status(
  p_order_id uuid,
  p_kitchen_status public.kitchen_status
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_mapped_order_status public.order_status;
begin
  if not public.has_any_role(array['super_admin', 'admin', 'kitchen_staff']::public.app_role[]) then
    raise exception 'Unauthorized kitchen action';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  update public.kitchen_orders
  set kitchen_status = p_kitchen_status,
      accepted_by = coalesce(accepted_by, case when p_kitchen_status in ('accepted', 'preparing') then v_actor_id else null end),
      accepted_at = coalesce(accepted_at, case when p_kitchen_status = 'accepted' then now() else null end),
      started_preparing_at = coalesce(started_preparing_at, case when p_kitchen_status = 'preparing' then now() else null end),
      ready_at = coalesce(ready_at, case when p_kitchen_status = 'ready' then now() else null end),
      completed_at = coalesce(completed_at, case when p_kitchen_status = 'completed' then now() else null end)
  where order_id = p_order_id;

  v_mapped_order_status := case p_kitchen_status
    when 'accepted' then 'confirmed'::public.order_status
    when 'preparing' then 'preparing'::public.order_status
    when 'ready' then 'ready'::public.order_status
    when 'completed' then
      case
        when v_order.order_type = 'delivery' then
          case
            when v_order.order_status in ('out_for_delivery', 'delivered') then v_order.order_status
            else 'ready'::public.order_status
          end
        else 'completed'::public.order_status
      end
    when 'cancelled' then 'cancelled'::public.order_status
    else v_order.order_status
  end;

  if v_mapped_order_status <> v_order.order_status then
    update public.orders
    set order_status = v_mapped_order_status,
        completed_at = case when v_mapped_order_status = 'completed' then coalesce(completed_at, now()) else completed_at end,
        cancelled_at = case when v_mapped_order_status = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end
    where id = p_order_id;

    insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
    values (p_order_id, v_order.order_status, v_mapped_order_status, v_actor_id, 'Updated by Kitchen');
  end if;

  if p_kitchen_status in ('accepted', 'completed') then
    perform public.deduct_order_inventory(p_order_id, v_actor_id);
  end if;

  if v_order.customer_id is not null and v_mapped_order_status <> v_order.order_status then
    insert into public.notifications (recipient_user_id, title, message, link, metadata)
    values (
      v_order.customer_id,
      'Order ' || v_order.order_number || ' is ' || replace(initcap(v_mapped_order_status::text), '_', ' '),
      'Token ' || v_order.token_number || ' updated.',
      '/orders/' || p_order_id::text,
      jsonb_build_object('order_id', p_order_id, 'status', v_mapped_order_status)
    );
  end if;
end;
$$;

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

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.order_type <> 'delivery' then
    raise exception 'Only delivery orders can be assigned to a delivery agent';
  end if;

  if v_order.order_status in ('delivered', 'cancelled') then
    raise exception 'Cannot assign delivery agent to a % order', v_order.order_status;
  end if;

  select * into v_agent from public.delivery_agents where id = p_agent_id and is_active = true;
  if not found then
    raise exception 'Delivery agent is inactive or not found';
  end if;

  insert into public.delivery_assignments (
    order_id, agent_id, assigned_by, status, assigned_at, accepted_at, picked_up_at
  )
  values (
    p_order_id, p_agent_id, v_actor_id, 'out_for_delivery', now(), now(), now()
  )
  on conflict (order_id)
  do update set
    agent_id = p_agent_id,
    assigned_by = v_actor_id,
    status = 'out_for_delivery',
    assigned_at = now(),
    accepted_at = coalesce(public.delivery_assignments.accepted_at, now()),
    picked_up_at = coalesce(public.delivery_assignments.picked_up_at, now()),
    delivered_at = null;

  update public.kitchen_orders
  set kitchen_status = 'completed',
      ready_at = coalesce(ready_at, now()),
      completed_at = coalesce(completed_at, now())
  where order_id = p_order_id
    and kitchen_status <> 'cancelled';

  if v_order.order_status <> 'out_for_delivery' then
    update public.orders
    set order_status = 'out_for_delivery',
        completed_at = null
    where id = p_order_id;

    insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
    values (
      p_order_id,
      v_order.order_status,
      'out_for_delivery',
      v_actor_id,
      'Out for delivery — assigned to ' || v_agent.full_name
    );
  end if;

  perform public.deduct_order_inventory(p_order_id, v_actor_id);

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

  if v_order.customer_id is not null then
    insert into public.notifications (recipient_user_id, title, message, link, metadata)
    values (
      v_order.customer_id,
      'Order ' || v_order.order_number || ': Out for Delivery',
      'Delivery partner ' || v_agent.full_name || ' is on the way with your order.',
      '/orders/' || p_order_id::text,
      jsonb_build_object('order_id', p_order_id, 'status', 'out_for_delivery')
    );
  end if;
end;
$$;

create or replace function public.transition_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_is_staff boolean := public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]);
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  if not v_is_staff then
    if v_order.customer_id = v_actor_id and p_new_status = 'cancelled' and v_order.order_status = 'placed' then
      null;
    else
      raise exception 'Unauthorized status transition';
    end if;
  end if;

  update public.orders
  set order_status = p_new_status,
      cancellation_reason = case when p_new_status = 'cancelled' then coalesce(p_reason, cancellation_reason) else cancellation_reason end,
      cancelled_at = case when p_new_status = 'cancelled' then now() else cancelled_at end,
      completed_at = case when p_new_status in ('delivered', 'picked_up', 'completed') then coalesce(completed_at, now()) else completed_at end
  where id = p_order_id;

  insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
  values (p_order_id, v_order.order_status, p_new_status, v_actor_id, p_reason);

  if p_new_status = 'cancelled' then
    update public.kitchen_orders set kitchen_status = 'cancelled' where order_id = p_order_id;
    update public.delivery_assignments set status = 'cancelled' where order_id = p_order_id;
    if v_order.table_id is not null then
      update public.restaurant_tables set status = 'available' where id = v_order.table_id;
    end if;
  elsif p_new_status in ('delivered', 'picked_up', 'completed') then
    update public.kitchen_orders set kitchen_status = 'completed', completed_at = coalesce(completed_at, now()) where order_id = p_order_id;
    if p_new_status = 'delivered' then
      update public.delivery_assignments
      set status = 'delivered',
          delivered_at = coalesce(delivered_at, now())
      where order_id = p_order_id;
      update public.delivery_agents da
      set total_deliveries = da.total_deliveries + 1
      from public.delivery_assignments das
      where das.order_id = p_order_id and da.id = das.agent_id;
    end if;
    if v_order.table_id is not null then
      update public.restaurant_tables set status = 'available' where id = v_order.table_id;
    end if;
    perform public.deduct_order_inventory(p_order_id, v_actor_id);
  elsif p_new_status = 'out_for_delivery' then
    update public.kitchen_orders set kitchen_status = 'completed', completed_at = coalesce(completed_at, now()) where order_id = p_order_id;
    update public.delivery_assignments
    set status = 'out_for_delivery',
        picked_up_at = coalesce(picked_up_at, now())
    where order_id = p_order_id;
  elsif p_new_status = 'confirmed' then
    update public.kitchen_orders set kitchen_status = 'accepted', accepted_at = coalesce(accepted_at, now()) where order_id = p_order_id;
    perform public.deduct_order_inventory(p_order_id, v_actor_id);
  elsif p_new_status = 'preparing' then
    update public.kitchen_orders set kitchen_status = 'preparing', started_preparing_at = coalesce(started_preparing_at, now()) where order_id = p_order_id;
  elsif p_new_status = 'ready' then
    update public.kitchen_orders set kitchen_status = 'ready', ready_at = coalesce(ready_at, now()) where order_id = p_order_id;
  end if;

  if v_order.customer_id is not null then
    insert into public.notifications (recipient_user_id, title, message, link, metadata)
    values (
      v_order.customer_id,
      'Order ' || v_order.order_number || ': ' || replace(initcap(p_new_status::text), '_', ' '),
      coalesce(p_reason, 'Your order status has changed.'),
      '/orders/' || p_order_id::text,
      jsonb_build_object('order_id', p_order_id)
    );
  end if;
end;
$$;
