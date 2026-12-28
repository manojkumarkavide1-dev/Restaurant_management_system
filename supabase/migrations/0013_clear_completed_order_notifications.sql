-- ============================================================================
-- 0013_clear_completed_order_notifications.sql
-- Clear stored user notifications once an order is delivered, picked up,
-- completed, or cancelled, and avoid storing post-completion notifications.
-- ============================================================================

alter table public.notifications replica identity full;

do $$ begin
  create policy "notifications_delete_own" on public.notifications
    for delete using (
      recipient_user_id = auth.uid()
      or (
        target_role is not null
        and target_role = any(public.current_user_roles())
        and public.has_any_role(array['super_admin', 'admin']::public.app_role[])
      )
    );
exception when duplicate_object then null; end $$;

create or replace function public.clear_notifications_for_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notifications
  where recipient_user_id is not null
    and (
      (metadata ->> 'order_id') = p_order_id::text
      or link = '/orders/' || p_order_id::text
    );
end;
$$;

-- Trigger safety net whenever orders.order_status reaches a finished state
create or replace function public.trg_fn_clear_completed_order_notifications()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.order_status in ('delivered', 'picked_up', 'completed', 'cancelled') then
    perform public.clear_notifications_for_order(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_clear_notifications_on_order_complete on public.orders;
create trigger trg_clear_notifications_on_order_complete
  after update of order_status on public.orders
  for each row execute function public.trg_fn_clear_completed_order_notifications();

-- Update update_delivery_status so 'delivered' clears notifications and does NOT store a new one
create or replace function public.update_delivery_status(
  p_order_id uuid,
  p_status public.delivery_status
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_assign public.delivery_assignments%rowtype;
  v_agent public.delivery_agents%rowtype;
  v_order public.orders%rowtype;
begin
  select * into v_assign from public.delivery_assignments where order_id = p_order_id for update;
  if not found then
    raise exception 'Delivery assignment not found';
  end if;

  select * into v_agent from public.delivery_agents where id = v_assign.agent_id;

  if not (
    public.has_any_role(array['super_admin', 'admin']::public.app_role[])
    or (public.has_role('delivery_agent') and v_agent.user_id = v_actor_id)
  ) then
    raise exception 'Unauthorized delivery update';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;

  update public.delivery_assignments
  set status = p_status,
      accepted_at = case when p_status = 'accepted' then now() else accepted_at end,
      picked_up_at = case when p_status in ('picked_up', 'out_for_delivery') then coalesce(picked_up_at, now()) else picked_up_at end,
      delivered_at = case when p_status = 'delivered' then now() else delivered_at end
  where id = v_assign.id;

  if p_status = 'out_for_delivery' then
    update public.orders set order_status = 'out_for_delivery' where id = p_order_id;
    insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
    values (p_order_id, v_order.order_status, 'out_for_delivery', v_actor_id, 'Out for delivery by ' || v_agent.full_name);

    if v_order.customer_id is not null then
      insert into public.notifications (recipient_user_id, title, message, link, metadata)
      values (
        v_order.customer_id,
        'Delivery Update: ' || v_order.order_number,
        'Status: Out For Delivery',
        '/orders/' || p_order_id::text,
        jsonb_build_object('order_id', p_order_id)
      );
    end if;
  elsif p_status = 'delivered' then
    update public.orders
    set order_status = 'delivered',
        completed_at = coalesce(completed_at, now())
    where id = p_order_id;
    update public.kitchen_orders set kitchen_status = 'completed', completed_at = coalesce(completed_at, now()) where order_id = p_order_id;
    update public.delivery_agents set total_deliveries = total_deliveries + 1 where id = v_agent.id;

    insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
    values (p_order_id, v_order.order_status, 'delivered', v_actor_id, 'Delivered by ' || v_agent.full_name);

    perform public.clear_notifications_for_order(p_order_id);
  elsif v_order.customer_id is not null then
    insert into public.notifications (recipient_user_id, title, message, link, metadata)
    values (
      v_order.customer_id,
      'Delivery Update: ' || v_order.order_number,
      'Status: ' || replace(initcap(p_status::text), '_', ' '),
      '/orders/' || p_order_id::text,
      jsonb_build_object('order_id', p_order_id)
    );
  end if;
end;
$$;

-- Update transition_order_status so completed/delivered/picked_up/cancelled clear notifications without storing new ones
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

  if p_new_status in ('delivered', 'picked_up', 'completed', 'cancelled') then
    perform public.clear_notifications_for_order(p_order_id);
  elsif v_order.customer_id is not null then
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

-- Update update_kitchen_status so finished states clear user notifications instead of storing new ones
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

  if v_mapped_order_status in ('delivered', 'picked_up', 'completed', 'cancelled') then
    perform public.clear_notifications_for_order(p_order_id);
  elsif v_order.customer_id is not null and v_mapped_order_status <> v_order.order_status then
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

-- Purge any existing stored user notifications for already completed/delivered/cancelled orders
delete from public.notifications n
using public.orders o
where n.recipient_user_id is not null
  and (
    (n.metadata ->> 'order_id') = o.id::text
    or n.link = '/orders/' || o.id::text
  )
  and o.order_status in ('delivered', 'picked_up', 'completed', 'cancelled');
