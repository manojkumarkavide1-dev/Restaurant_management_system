-- ============================================================================
-- 0014_cod_collection_marks_delivered.sql
-- Automatically mark delivery orders as 'delivered' when full COD / cash
-- payment is collected by the delivery agent (or for an out_for_delivery order).
-- ============================================================================

create or replace function public.record_order_payment(
  p_order_id uuid,
  p_payment_method public.payment_method,
  p_amount numeric,
  p_reference_number text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_settings public.restaurant_settings%rowtype;
  v_pay_status public.payment_status;
  v_new_paid numeric(10,2);
  v_new_order_pay_status public.payment_status;
  v_is_assigned_agent boolean := false;
  v_auto_delivered boolean := false;
  v_agent_name text;
begin
  select exists (
    select 1 from public.delivery_assignments da
    join public.delivery_agents dag on dag.id = da.agent_id
    where da.order_id = p_order_id and dag.user_id = v_actor_id
  ) into v_is_assigned_agent;

  if not (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or (public.has_role('delivery_agent') and v_is_assigned_agent)
  ) then
    raise exception 'Unauthorized to record payment for this order';
  end if;

  if p_amount <= 0 then
    raise exception 'Payment amount must be positive';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;

  v_pay_status := case when p_payment_method in ('cash', 'cod') then 'cash_collected' else 'successful' end;

  insert into public.order_payments (
    order_id, payment_method, amount, status, reference_number, collected_by, collected_at, notes
  ) values (
    p_order_id, p_payment_method, p_amount, v_pay_status, p_reference_number, v_actor_id, now(), p_notes
  );

  insert into public.payment_transactions (
    order_id, gateway, gateway_payment_id, amount, currency, status
  ) values (
    p_order_id, 'manual', p_reference_number, p_amount, v_settings.currency_code, v_pay_status
  );

  v_new_paid := round(v_order.amount_paid + p_amount, 2);

  if v_new_paid >= v_order.total_amount then
    v_new_order_pay_status := v_pay_status;
  else
    v_new_order_pay_status := 'partially_paid';
  end if;

  update public.orders
  set amount_paid = v_new_paid,
      payment_status = v_new_order_pay_status,
      payment_method = p_payment_method
  where id = p_order_id;

  -- When full COD/cash is collected for a delivery order by the delivery agent
  -- (or while the order is already out_for_delivery), automatically complete delivery.
  if v_order.order_type = 'delivery'
     and p_payment_method in ('cash', 'cod')
     and v_new_paid >= v_order.total_amount
     and v_order.order_status <> 'delivered'
     and v_order.order_status <> 'cancelled'
     and (v_is_assigned_agent or v_order.order_status = 'out_for_delivery') then

    v_auto_delivered := true;

    select dag.full_name into v_agent_name
    from public.delivery_assignments da
    join public.delivery_agents dag on dag.id = da.agent_id
    where da.order_id = p_order_id
    limit 1;

    update public.orders
    set order_status = 'delivered',
        completed_at = coalesce(completed_at, now())
    where id = p_order_id;

    update public.kitchen_orders
    set kitchen_status = 'completed',
        completed_at = coalesce(completed_at, now())
    where order_id = p_order_id;

    update public.delivery_assignments
    set status = 'delivered',
        accepted_at = coalesce(accepted_at, now()),
        picked_up_at = coalesce(picked_up_at, now()),
        delivered_at = coalesce(delivered_at, now())
    where order_id = p_order_id;

    update public.delivery_agents da
    set total_deliveries = da.total_deliveries + 1
    from public.delivery_assignments das
    where das.order_id = p_order_id and da.id = das.agent_id;

    insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
    values (
      p_order_id,
      v_order.order_status,
      'delivered',
      v_actor_id,
      'Delivered after COD cash collection' || coalesce(' by ' || v_agent_name, '')
    );

    perform public.deduct_order_inventory(p_order_id, v_actor_id);
    perform public.clear_notifications_for_order(p_order_id);
  end if;

  perform public.write_audit_log(
    'payment_recorded',
    'orders',
    p_order_id::text,
    null,
    jsonb_build_object(
      'method', p_payment_method,
      'amount', p_amount,
      'new_paid', v_new_paid,
      'auto_delivered', v_auto_delivered
    )
  );

  return jsonb_build_object(
    'order_id', p_order_id,
    'amount_paid', v_new_paid,
    'remaining_balance', greatest(0, v_order.total_amount - v_new_paid),
    'payment_status', v_new_order_pay_status,
    'auto_delivered', v_auto_delivered
  );
end;
$$;
