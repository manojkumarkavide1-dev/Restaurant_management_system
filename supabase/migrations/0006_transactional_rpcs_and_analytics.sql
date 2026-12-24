-- ============================================================================
-- 0006_transactional_rpcs_and_analytics.sql
-- Secure Transactional RPCs for Checkout, POS, Payments, Kitchen, Delivery,
-- Inventory, Price Scheduling, and Day/Month/Year Reconciled Analytics
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Server-side Coupon Validator
-- ----------------------------------------------------------------------------
create or replace function public.validate_coupon_server(
  p_code text,
  p_user_id uuid,
  p_subtotal numeric,
  p_items jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons%rowtype;
  v_user_uses integer := 0;
  v_prior_orders integer := 0;
  v_eligible_subtotal numeric := 0;
  v_discount numeric := 0;
begin
  if p_code is null or trim(p_code) = '' then
    return jsonb_build_object('valid', false, 'message', 'Empty coupon code');
  end if;

  select * into v_coupon
  from public.coupons
  where upper(code) = upper(trim(p_code)) and is_active = true;

  if not found then
    return jsonb_build_object('valid', false, 'message', 'Invalid or inactive coupon code');
  end if;

  if v_coupon.starts_at > now() then
    return jsonb_build_object('valid', false, 'message', 'This coupon is not active yet');
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    return jsonb_build_object('valid', false, 'message', 'This coupon has expired');
  end if;

  if v_coupon.usage_limit is not null and v_coupon.times_used >= v_coupon.usage_limit then
    return jsonb_build_object('valid', false, 'message', 'Coupon usage limit reached');
  end if;

  if p_user_id is not null then
    select count(*) into v_user_uses
    from public.coupon_usage
    where coupon_id = v_coupon.id and user_id = p_user_id;

    if v_user_uses >= v_coupon.per_customer_limit then
      return jsonb_build_object('valid', false, 'message', 'You have already used this coupon');
    end if;

    if v_coupon.scope = 'first_order' then
      select count(*) into v_prior_orders
      from public.orders
      where customer_id = p_user_id and order_status <> 'cancelled';
      if v_prior_orders > 0 then
        return jsonb_build_object('valid', false, 'message', 'Valid only on your first order');
      end if;
    end if;
  elsif v_coupon.scope = 'first_order' then
    return jsonb_build_object('valid', false, 'message', 'Sign in required for first-order coupons');
  end if;

  if p_subtotal < v_coupon.min_order_value then
    return jsonb_build_object(
      'valid', false,
      'message', 'Minimum order value of ' || v_coupon.min_order_value || ' required'
    );
  end if;

  -- Determine eligible subtotal by scope
  if v_coupon.scope in ('all', 'first_order') then
    v_eligible_subtotal := p_subtotal;
  elsif v_coupon.scope = 'category' then
    select coalesce(sum((item ->> 'line_total')::numeric), 0) into v_eligible_subtotal
    from jsonb_array_elements(p_items) as item
    join public.food_items fi on fi.id = (item ->> 'food_item_id')::uuid
    where fi.category_id = v_coupon.target_category_id;
  elsif v_coupon.scope = 'food_item' then
    select coalesce(sum((item ->> 'line_total')::numeric), 0) into v_eligible_subtotal
    from jsonb_array_elements(p_items) as item
    where (item ->> 'food_item_id')::uuid = v_coupon.target_food_item_id;
  end if;

  if v_eligible_subtotal <= 0 then
    return jsonb_build_object('valid', false, 'message', 'No items in cart qualify for this coupon');
  end if;

  if v_coupon.discount_type = 'percentage' then
    v_discount := round((v_eligible_subtotal * v_coupon.discount_value / 100.0), 2);
    if v_coupon.max_discount is not null then
      v_discount := least(v_discount, v_coupon.max_discount);
    end if;
  else
    v_discount := least(v_coupon.discount_value, v_eligible_subtotal);
  end if;

  return jsonb_build_object(
    'valid', true,
    'coupon_id', v_coupon.id,
    'code', v_coupon.code,
    'discount_amount', v_discount,
    'message', 'Coupon applied successfully'
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Place Online Customer Order (Server-calculated, Idempotent)
-- ----------------------------------------------------------------------------
create or replace function public.place_online_order(
  p_order_type public.order_type,
  p_payment_method public.payment_method,
  p_address_id uuid default null,
  p_pickup_time timestamptz default null,
  p_coupon_code text default null,
  p_special_instructions text default null,
  p_idempotency_key text default null,
  p_items jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_settings public.restaurant_settings%rowtype;
  v_address public.addresses%rowtype;
  v_existing public.orders%rowtype;
  v_item jsonb;
  v_food public.food_items%rowtype;
  v_cat_name text;
  v_qty integer;
  v_cust_id uuid;
  v_cust_rec public.food_customizations%rowtype;
  v_cust_total numeric(10,2);
  v_cust_list jsonb;
  v_line_total numeric(10,2);
  v_subtotal numeric(10,2) := 0;
  v_resolved_items jsonb := '[]'::jsonb;
  v_coupon_res jsonb;
  v_coupon_id uuid;
  v_discount numeric(10,2) := 0;
  v_tax numeric(10,2) := 0;
  v_delivery_charge numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_ids record;
  v_order_id uuid;
  v_addr_snapshot jsonb := null;
begin
  if v_user_id is null then
    raise exception 'Authentication required to place an online order';
  end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'order_id', v_existing.id,
        'order_number', v_existing.order_number,
        'token_number', v_existing.token_number,
        'total_amount', v_existing.total_amount,
        'deduplicated', true
      );
    end if;
  end if;

  if p_order_type not in ('delivery', 'takeaway') then
    raise exception 'Online customers can only choose delivery or takeaway';
  end if;

  if p_payment_method not in ('razorpay', 'cod', 'cash') then
    raise exception 'Unsupported online payment method';
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;
  if not coalesce(v_settings.is_open, false) then
    raise exception 'Restaurant is currently closed and not accepting online orders';
  end if;

  select * into v_profile from public.profiles where id = v_user_id;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Order must contain at least one item';
  end if;

  if p_order_type = 'delivery' then
    if p_address_id is null then
      raise exception 'Delivery address is required';
    end if;
    select * into v_address from public.addresses where id = p_address_id and user_id = v_user_id;
    if not found then
      raise exception 'Selected delivery address not found';
    end if;
    v_addr_snapshot := jsonb_build_object(
      'label', v_address.label,
      'recipient_name', v_address.recipient_name,
      'mobile', v_address.mobile,
      'address_line', v_address.address_line,
      'landmark', v_address.landmark,
      'city', v_address.city,
      'pin_code', v_address.pin_code,
      'lat', v_address.lat,
      'lng', v_address.lng
    );
  end if;

  -- Resolve items with authoritative DB prices
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_qty <= 0 then
      raise exception 'Item quantity must be greater than zero';
    end if;

    select * into v_food
    from public.food_items
    where id = (v_item ->> 'food_item_id')::uuid and is_archived = false;

    if not found then
      raise exception 'Food item no longer exists';
    end if;

    if v_food.availability_status <> 'available' then
      raise exception '% is currently %', v_food.name, replace(v_food.availability_status::text, '_', ' ');
    end if;

    if v_food.track_inventory and v_food.available_quantity is not null and v_food.available_quantity < v_qty then
      raise exception 'Only % units of % left in stock', v_food.available_quantity, v_food.name;
    end if;

    select name into v_cat_name from public.food_categories where id = v_food.category_id;

    v_cust_total := 0;
    v_cust_list := '[]'::jsonb;
    if jsonb_typeof(v_item -> 'customization_ids') = 'array' then
      for v_cust_id in
        select (val)::uuid from jsonb_array_elements_text(v_item -> 'customization_ids') as val
      loop
        select * into v_cust_rec
        from public.food_customizations
        where id = v_cust_id and food_item_id = v_food.id and is_available = true;
        if found then
          v_cust_total := v_cust_total + v_cust_rec.additional_price;
          v_cust_list := v_cust_list || jsonb_build_object(
            'id', v_cust_rec.id,
            'group_name', v_cust_rec.group_name,
            'option_name', v_cust_rec.option_name,
            'additional_price', v_cust_rec.additional_price
          );
        end if;
      end loop;
    end if;

    v_line_total := round((v_food.current_price + v_cust_total) * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;

    v_resolved_items := v_resolved_items || jsonb_build_object(
      'food_item_id', v_food.id,
      'food_name', v_food.name,
      'category_name', v_cat_name,
      'dietary_type', v_food.dietary_type,
      'purchased_unit_price', v_food.current_price,
      'customization_total', v_cust_total,
      'quantity', v_qty,
      'customizations', v_cust_list,
      'special_instructions', v_item ->> 'special_instructions',
      'line_total', v_line_total
    );
  end loop;

  if v_subtotal < v_settings.min_order_value then
    raise exception 'Minimum order value is % %', v_settings.currency_symbol, v_settings.min_order_value;
  end if;

  if p_coupon_code is not null and trim(p_coupon_code) <> '' then
    v_coupon_res := public.validate_coupon_server(p_coupon_code, v_user_id, v_subtotal, v_resolved_items);
    if not (v_coupon_res ->> 'valid')::boolean then
      raise exception '%', v_coupon_res ->> 'message';
    end if;
    v_coupon_id := (v_coupon_res ->> 'coupon_id')::uuid;
    v_discount := (v_coupon_res ->> 'discount_amount')::numeric;
  end if;

  v_tax := round(greatest(0, v_subtotal - v_discount) * (v_settings.tax_rate_percent / 100.0), 2);

  if p_order_type = 'delivery' then
    if v_settings.free_delivery_above is not null and v_subtotal >= v_settings.free_delivery_above then
      v_delivery_charge := 0;
    else
      v_delivery_charge := v_settings.delivery_charge;
    end if;
  else
    v_delivery_charge := 0;
  end if;

  v_total := round(greatest(0, v_subtotal - v_discount + v_tax + v_delivery_charge), 2);

  select * into v_ids from public.next_order_identifiers(v_settings.timezone);

  insert into public.orders (
    order_number, token_number, customer_id, guest_name, guest_phone, guest_email,
    order_source, order_type, pickup_time, delivery_address_snapshot,
    subtotal, discount_amount, coupon_id, coupon_code, tax_amount, delivery_charge, total_amount,
    payment_method, payment_status, order_status, special_instructions,
    idempotency_key, estimated_delivery_at, created_by
  ) values (
    v_ids.order_number, v_ids.token_number, v_user_id,
    coalesce(nullif(v_address.recipient_name, ''), v_profile.full_name),
    coalesce(nullif(v_address.mobile, ''), v_profile.mobile),
    v_profile.email,
    'online', p_order_type, p_pickup_time, v_addr_snapshot,
    v_subtotal, v_discount, v_coupon_id, case when v_coupon_id is not null then upper(trim(p_coupon_code)) else null end,
    v_tax, v_delivery_charge, v_total,
    p_payment_method, 'pending', 'placed', p_special_instructions,
    p_idempotency_key, now() + make_interval(mins => v_settings.prep_time_minutes + case when p_order_type = 'delivery' then 20 else 0 end),
    v_user_id
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, food_item_id, food_name, category_name, dietary_type,
    purchased_unit_price, customization_total, quantity, customizations, special_instructions, item_total
  )
  select
    v_order_id,
    (el ->> 'food_item_id')::uuid,
    el ->> 'food_name',
    el ->> 'category_name',
    (el ->> 'dietary_type')::public.dietary_type,
    (el ->> 'purchased_unit_price')::numeric,
    (el ->> 'customization_total')::numeric,
    (el ->> 'quantity')::integer,
    el -> 'customizations',
    el ->> 'special_instructions',
    (el ->> 'line_total')::numeric
  from jsonb_array_elements(v_resolved_items) as el;

  insert into public.order_payments (order_id, payment_method, amount, status)
  values (v_order_id, p_payment_method, v_total, 'pending');

  insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
  values (v_order_id, null, 'placed', v_user_id, 'Order placed online');

  insert into public.kitchen_orders (order_id, token_number, kitchen_status)
  values (v_order_id, v_ids.token_number, 'new');

  if v_coupon_id is not null then
    insert into public.coupon_usage (coupon_id, order_id, user_id, discount_applied)
    values (v_coupon_id, v_order_id, v_user_id, v_discount);

    update public.coupons set times_used = times_used + 1 where id = v_coupon_id;
  end if;

  -- Clear persisted server cart
  delete from public.cart_items
  where cart_id in (select id from public.carts where user_id = v_user_id);

  insert into public.notifications (target_role, title, message, link, metadata)
  values
    ('admin', 'New Online Order ' || v_ids.order_number, 'Token ' || v_ids.token_number || ' • Total ' || v_settings.currency_symbol || v_total, '/admin/orders', jsonb_build_object('order_id', v_order_id)),
    ('kitchen_staff', 'New Kitchen Ticket ' || v_ids.token_number, 'Online ' || p_order_type::text || ' order received.', '/kitchen', jsonb_build_object('order_id', v_order_id));

  insert into public.notifications (recipient_user_id, title, message, link, metadata)
  values (
    v_user_id,
    'Order Placed: ' || v_ids.order_number,
    'Your order has been sent to the restaurant. Token: ' || v_ids.token_number,
    '/orders/' || v_order_id::text,
    jsonb_build_object('order_id', v_order_id)
  );

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_ids.order_number,
    'token_number', v_ids.token_number,
    'total_amount', v_total,
    'deduplicated', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Create POS / Walk-In / Manual Counter Order (Admin / Super Admin / Cashier)
-- ----------------------------------------------------------------------------
create or replace function public.create_pos_order(
  p_order_source public.order_source default 'admin_pos',
  p_order_type public.order_type default 'dine_in',
  p_customer_id uuid default null,
  p_guest_name text default 'Walk-in Guest',
  p_guest_phone text default null,
  p_guest_email text default null,
  p_table_id uuid default null,
  p_table_number text default null,
  p_guest_count integer default null,
  p_pickup_time timestamptz default null,
  p_delivery_address jsonb default null,
  p_manual_discount numeric default 0,
  p_coupon_code text default null,
  p_special_instructions text default null,
  p_idempotency_key text default null,
  p_items jsonb default '[]'::jsonb,
  p_payments jsonb default '[]'::jsonb,
  p_send_to_kitchen boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_settings public.restaurant_settings%rowtype;
  v_existing public.orders%rowtype;
  v_cust_profile public.profiles%rowtype;
  v_item jsonb;
  v_food public.food_items%rowtype;
  v_cat_name text;
  v_qty integer;
  v_cust_id uuid;
  v_cust_rec public.food_customizations%rowtype;
  v_cust_total numeric(10,2);
  v_cust_list jsonb;
  v_line_total numeric(10,2);
  v_subtotal numeric(10,2) := 0;
  v_resolved_items jsonb := '[]'::jsonb;
  v_coupon_res jsonb;
  v_coupon_id uuid;
  v_discount numeric(10,2) := greatest(0, coalesce(p_manual_discount, 0));
  v_tax numeric(10,2) := 0;
  v_delivery_charge numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_ids record;
  v_order_id uuid;
  v_pay jsonb;
  v_paid_sum numeric(10,2) := 0;
  v_primary_method public.payment_method := 'cash';
  v_pay_status public.payment_status := 'pending';
  v_init_order_status public.order_status;
  v_table_num text := p_table_number;
begin
  if not public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]) then
    raise exception 'Unauthorized: POS access restricted to Admin, Super Admin, and Cashier';
  end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'order_id', v_existing.id,
        'order_number', v_existing.order_number,
        'token_number', v_existing.token_number,
        'total_amount', v_existing.total_amount,
        'deduplicated', true
      );
    end if;
  end if;

  if p_order_source = 'online' then
    raise exception 'POS orders must use admin_pos or manual_counter source';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Order must contain at least one item';
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;

  if p_customer_id is not null then
    select * into v_cust_profile from public.profiles where id = p_customer_id;
  end if;

  if p_table_id is not null then
    select table_number into v_table_num from public.restaurant_tables where id = p_table_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_qty <= 0 then
      raise exception 'Item quantity must be greater than zero';
    end if;

    select * into v_food
    from public.food_items
    where id = (v_item ->> 'food_item_id')::uuid and is_archived = false;

    if not found then
      raise exception 'Food item not found';
    end if;

    if v_food.availability_status <> 'available' then
      raise exception '% is currently unavailable (%)', v_food.name, v_food.availability_status;
    end if;

    if v_food.track_inventory and v_food.available_quantity is not null and v_food.available_quantity < v_qty then
      raise exception 'Only % units of % available', v_food.available_quantity, v_food.name;
    end if;

    select name into v_cat_name from public.food_categories where id = v_food.category_id;

    v_cust_total := 0;
    v_cust_list := '[]'::jsonb;
    if jsonb_typeof(v_item -> 'customization_ids') = 'array' then
      for v_cust_id in
        select (val)::uuid from jsonb_array_elements_text(v_item -> 'customization_ids') as val
      loop
        select * into v_cust_rec
        from public.food_customizations
        where id = v_cust_id and food_item_id = v_food.id and is_available = true;
        if found then
          v_cust_total := v_cust_total + v_cust_rec.additional_price;
          v_cust_list := v_cust_list || jsonb_build_object(
            'id', v_cust_rec.id,
            'group_name', v_cust_rec.group_name,
            'option_name', v_cust_rec.option_name,
            'additional_price', v_cust_rec.additional_price
          );
        end if;
      end loop;
    end if;

    v_line_total := round((v_food.current_price + v_cust_total) * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;

    v_resolved_items := v_resolved_items || jsonb_build_object(
      'food_item_id', v_food.id,
      'food_name', v_food.name,
      'category_name', v_cat_name,
      'dietary_type', v_food.dietary_type,
      'purchased_unit_price', v_food.current_price,
      'customization_total', v_cust_total,
      'quantity', v_qty,
      'customizations', v_cust_list,
      'special_instructions', v_item ->> 'special_instructions',
      'line_total', v_line_total
    );
  end loop;

  if p_coupon_code is not null and trim(p_coupon_code) <> '' then
    v_coupon_res := public.validate_coupon_server(p_coupon_code, p_customer_id, v_subtotal, v_resolved_items);
    if not (v_coupon_res ->> 'valid')::boolean then
      raise exception '%', v_coupon_res ->> 'message';
    end if;
    v_coupon_id := (v_coupon_res ->> 'coupon_id')::uuid;
    v_discount := v_discount + (v_coupon_res ->> 'discount_amount')::numeric;
  end if;

  v_discount := least(v_discount, v_subtotal);
  v_tax := round(greatest(0, v_subtotal - v_discount) * (v_settings.tax_rate_percent / 100.0), 2);

  if p_order_type = 'delivery' then
    if p_delivery_address is null then
      raise exception 'Delivery address required for POS delivery orders';
    end if;
    if v_settings.free_delivery_above is not null and v_subtotal >= v_settings.free_delivery_above then
      v_delivery_charge := 0;
    else
      v_delivery_charge := v_settings.delivery_charge;
    end if;
  end if;

  v_total := round(greatest(0, v_subtotal - v_discount + v_tax + v_delivery_charge), 2);
  select * into v_ids from public.next_order_identifiers(v_settings.timezone);

  v_init_order_status := case when p_send_to_kitchen then 'confirmed' else 'placed' end;

  -- Process optional explicit payments recorded by cashier (never auto-collected unless flagged)
  if jsonb_typeof(p_payments) = 'array' and jsonb_array_length(p_payments) > 0 then
    v_primary_method := ((p_payments -> 0) ->> 'payment_method')::public.payment_method;
    for v_pay in select * from jsonb_array_elements(p_payments)
    loop
      if coalesce((v_pay ->> 'mark_collected')::boolean, false) then
        v_paid_sum := v_paid_sum + coalesce((v_pay ->> 'amount')::numeric, 0);
      end if;
    end loop;

    if v_paid_sum >= v_total and v_total > 0 then
      v_pay_status := case when v_primary_method in ('cash', 'cod') then 'cash_collected' else 'successful' end;
    elsif v_paid_sum > 0 then
      v_pay_status := 'partially_paid';
    end if;
  end if;

  insert into public.orders (
    order_number, token_number, customer_id, guest_name, guest_phone, guest_email,
    order_source, order_type, table_id, table_number, guest_count, pickup_time, delivery_address_snapshot,
    subtotal, discount_amount, coupon_id, coupon_code, tax_amount, delivery_charge, total_amount, amount_paid,
    payment_method, payment_status, order_status, special_instructions,
    idempotency_key, estimated_delivery_at, created_by
  ) values (
    v_ids.order_number, v_ids.token_number, p_customer_id,
    coalesce(nullif(trim(p_guest_name), ''), v_cust_profile.full_name, 'Walk-in Guest'),
    coalesce(nullif(trim(p_guest_phone), ''), v_cust_profile.mobile),
    coalesce(nullif(trim(p_guest_email), ''), v_cust_profile.email),
    p_order_source, p_order_type, p_table_id, v_table_num, p_guest_count, p_pickup_time, p_delivery_address,
    v_subtotal, v_discount, v_coupon_id, case when v_coupon_id is not null then upper(trim(p_coupon_code)) else null end,
    v_tax, v_delivery_charge, v_total, least(v_paid_sum, v_total),
    v_primary_method, v_pay_status, v_init_order_status, p_special_instructions,
    p_idempotency_key, now() + make_interval(mins => v_settings.prep_time_minutes), v_actor_id
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, food_item_id, food_name, category_name, dietary_type,
    purchased_unit_price, customization_total, quantity, customizations, special_instructions, item_total
  )
  select
    v_order_id,
    (el ->> 'food_item_id')::uuid,
    el ->> 'food_name',
    el ->> 'category_name',
    (el ->> 'dietary_type')::public.dietary_type,
    (el ->> 'purchased_unit_price')::numeric,
    (el ->> 'customization_total')::numeric,
    (el ->> 'quantity')::integer,
    el -> 'customizations',
    el ->> 'special_instructions',
    (el ->> 'line_total')::numeric
  from jsonb_array_elements(v_resolved_items) as el;

  if jsonb_typeof(p_payments) = 'array' and jsonb_array_length(p_payments) > 0 then
    for v_pay in select * from jsonb_array_elements(p_payments)
    loop
      declare
        v_amt numeric(10,2) := coalesce((v_pay ->> 'amount')::numeric, 0);
        v_collected boolean := coalesce((v_pay ->> 'mark_collected')::boolean, false);
        v_pm public.payment_method := (v_pay ->> 'payment_method')::public.payment_method;
        v_st public.payment_status := case
          when not v_collected then 'pending'
          when v_pm in ('cash', 'cod') then 'cash_collected'
          else 'successful'
        end;
      begin
        if v_amt > 0 then
          insert into public.order_payments (
            order_id, payment_method, amount, status, reference_number, collected_by, collected_at, notes
          ) values (
            v_order_id, v_pm, v_amt, v_st, v_pay ->> 'reference_number',
            case when v_collected then v_actor_id else null end,
            case when v_collected then now() else null end,
            v_pay ->> 'notes'
          );

          if v_collected then
            insert into public.payment_transactions (
              order_id, gateway, gateway_payment_id, amount, currency, status
            ) values (
              v_order_id, 'manual', v_pay ->> 'reference_number', v_amt, v_settings.currency_code, v_st
            );
          end if;
        end if;
      end;
    end loop;
  end if;

  if p_order_type = 'dine_in' and p_table_id is not null then
    update public.restaurant_tables set status = 'occupied' where id = p_table_id;
  end if;

  insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
  values (v_order_id, null, v_init_order_status, v_actor_id, 'Order created via ' || p_order_source::text);

  if p_send_to_kitchen then
    insert into public.kitchen_orders (order_id, token_number, kitchen_status)
    values (v_order_id, v_ids.token_number, 'new');
  end if;

  if v_coupon_id is not null then
    insert into public.coupon_usage (coupon_id, order_id, user_id, discount_applied)
    values (v_coupon_id, v_order_id, p_customer_id, v_discount);
    update public.coupons set times_used = times_used + 1 where id = v_coupon_id;
  end if;

  perform public.deduct_order_inventory(v_order_id, v_actor_id);

  insert into public.notifications (target_role, title, message, link, metadata)
  values
    ('admin', 'New POS Order ' || v_ids.order_number, 'Token ' || v_ids.token_number || ' • ' || p_order_type::text, '/admin/walkin-takeaway', jsonb_build_object('order_id', v_order_id)),
    ('kitchen_staff', 'New POS Ticket ' || v_ids.token_number, p_order_type::text || ' order sent from counter.', '/kitchen', jsonb_build_object('order_id', v_order_id));

  perform public.write_audit_log('pos_order_created', 'orders', v_order_id::text, null, jsonb_build_object('order_number', v_ids.order_number, 'total', v_total));

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_ids.order_number,
    'token_number', v_ids.token_number,
    'total_amount', v_total,
    'payment_status', v_pay_status,
    'deduplicated', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Record Payment Collection (Cash, UPI, Card, COD)
-- ----------------------------------------------------------------------------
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
begin
  if not (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or (
      public.has_role('delivery_agent')
      and exists (
        select 1 from public.delivery_assignments da
        join public.delivery_agents dag on dag.id = da.agent_id
        where da.order_id = p_order_id and dag.user_id = v_actor_id
      )
    )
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

  perform public.write_audit_log('payment_recorded', 'orders', p_order_id::text, null, jsonb_build_object('method', p_payment_method, 'amount', p_amount, 'new_paid', v_new_paid));

  return jsonb_build_object(
    'order_id', p_order_id,
    'amount_paid', v_new_paid,
    'remaining_balance', greatest(0, v_order.total_amount - v_new_paid),
    'payment_status', v_new_order_pay_status
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Kitchen Status & Order State Transitions
-- ----------------------------------------------------------------------------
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
  if not public.has_any_role(array['super_admin', 'admin', 'kitchen_staff', 'cashier']::public.app_role[]) then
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
    when 'completed' then 'completed'::public.order_status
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

  if v_order.customer_id is not null then
    insert into public.notifications (recipient_user_id, title, message, link, metadata)
    values (
      v_order.customer_id,
      'Order ' || v_order.order_number || ' is ' || initcap(p_kitchen_status::text),
      'Token ' || v_order.token_number || ' updated.',
      '/orders/' || p_order_id::text,
      jsonb_build_object('order_id', p_order_id, 'status', v_mapped_order_status)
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
    -- Customer can cancel only their own 'placed' order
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
    if v_order.table_id is not null then
      update public.restaurant_tables set status = 'available' where id = v_order.table_id;
    end if;
  elsif p_new_status in ('delivered', 'picked_up', 'completed') then
    update public.kitchen_orders set kitchen_status = 'completed', completed_at = coalesce(completed_at, now()) where order_id = p_order_id;
    if v_order.table_id is not null then
      update public.restaurant_tables set status = 'available' where id = v_order.table_id;
    end if;
    perform public.deduct_order_inventory(p_order_id, v_actor_id);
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

-- ----------------------------------------------------------------------------
-- 6. Delivery Assignment & Agent Status Updates
-- ----------------------------------------------------------------------------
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

  insert into public.notifications (recipient_user_id, title, message, link, metadata)
  values (
    v_agent.user_id,
    'New Delivery Assigned: ' || v_order.order_number,
    'Pickup Token ' || v_order.token_number || ' • Total ' || v_order.total_amount,
    '/agent',
    jsonb_build_object('order_id', p_order_id)
  );
end;
$$;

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
  elsif p_status = 'delivered' then
    update public.orders
    set order_status = 'delivered',
        completed_at = coalesce(completed_at, now())
    where id = p_order_id;
    update public.kitchen_orders set kitchen_status = 'completed', completed_at = coalesce(completed_at, now()) where order_id = p_order_id;
    update public.delivery_agents set total_deliveries = total_deliveries + 1 where id = v_agent.id;

    insert into public.order_status_history (order_id, from_status, to_status, changed_by, notes)
    values (p_order_id, v_order.order_status, 'delivered', v_actor_id, 'Delivered by ' || v_agent.full_name);
  end if;

  if v_order.customer_id is not null then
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

-- ----------------------------------------------------------------------------
-- 7. Inventory Adjustment & Scheduled Prices RPCs
-- ----------------------------------------------------------------------------
create or replace function public.adjust_inventory_stock(
  p_inventory_item_id uuid,
  p_movement_type public.inventory_movement_type,
  p_quantity numeric,
  p_notes text default null
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delta numeric(12,3);
  v_new_stock numeric(12,3);
begin
  if not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'Unauthorized inventory adjustment';
  end if;

  if p_movement_type in ('addition', 'reversal') then
    v_delta := abs(p_quantity);
  elsif p_movement_type in ('order_deduction', 'wastage') then
    v_delta := -abs(p_quantity);
  else
    v_delta := p_quantity;
  end if;

  update public.inventory_items
  set current_stock = greatest(0, current_stock + v_delta),
      last_restocked_at = case when p_movement_type = 'addition' then now() else last_restocked_at end
  where id = p_inventory_item_id
  returning current_stock into v_new_stock;

  if not found then
    raise exception 'Inventory item not found';
  end if;

  insert into public.inventory_movements (
    inventory_item_id, movement_type, quantity_delta, balance_after, notes, created_by
  ) values (
    p_inventory_item_id, p_movement_type, v_delta, v_new_stock, p_notes, auth.uid()
  );

  return v_new_stock;
end;
$$;

create or replace function public.apply_scheduled_food_prices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    select fph.id, fph.food_item_id, fph.new_price, fi.current_price
    from public.food_price_history fph
    join public.food_items fi on fi.id = fph.food_item_id
    where fph.status = 'scheduled' and fph.effective_from <= now()
    for update of fph
  loop
    update public.food_items set current_price = v_row.new_price where id = v_row.food_item_id;
    update public.food_price_history
    set status = 'applied', previous_price = v_row.current_price
    where id = v_row.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Analytics RPCs (Strict Asia/Kolkata TZ, Cancelled Orders Excluded from Sales)
-- ----------------------------------------------------------------------------
create or replace function public.get_sales_period_analytics(
  p_granularity text default 'day', -- 'day' | 'month' | 'year'
  p_target_date date default (now() at time zone 'Asia/Kolkata')::date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz text := 'Asia/Kolkata';
  v_start timestamptz;
  v_end timestamptz;
  v_summary jsonb;
  v_series jsonb;
  v_sources jsonb;
  v_types jsonb;
  v_payments jsonb;
  v_categories jsonb;
  v_top_items jsonb;
  v_least_items jsonb;
begin
  if not public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]) then
    raise exception 'Unauthorized analytics query';
  end if;

  select timezone into v_tz from public.restaurant_settings where id = 1;
  v_tz := coalesce(v_tz, 'Asia/Kolkata');

  if p_granularity = 'day' then
    v_start := (p_target_date::timestamp at time zone v_tz);
    v_end := ((p_target_date + 1)::timestamp at time zone v_tz);
  elsif p_granularity = 'month' then
    v_start := (date_trunc('month', p_target_date)::timestamp at time zone v_tz);
    v_end := ((date_trunc('month', p_target_date) + interval '1 month')::timestamp at time zone v_tz);
  elsif p_granularity = 'year' then
    v_start := (date_trunc('year', p_target_date)::timestamp at time zone v_tz);
    v_end := ((date_trunc('year', p_target_date) + interval '1 year')::timestamp at time zone v_tz);
  else
    raise exception 'Invalid granularity: %', p_granularity;
  end if;

  -- KPI Summary
  select jsonb_build_object(
    'total_orders', count(*),
    'completed_orders', count(*) filter (where order_status in ('delivered', 'picked_up', 'completed')),
    'pending_orders', count(*) filter (where order_status not in ('delivered', 'picked_up', 'completed', 'cancelled')),
    'cancelled_orders', count(*) filter (where order_status = 'cancelled'),
    'gross_sales', coalesce(sum(subtotal) filter (where order_status <> 'cancelled'), 0),
    'discounts', coalesce(sum(discount_amount) filter (where order_status <> 'cancelled'), 0),
    'taxes', coalesce(sum(tax_amount) filter (where order_status <> 'cancelled'), 0),
    'delivery_charges', coalesce(sum(delivery_charge) filter (where order_status <> 'cancelled'), 0),
    'net_sales', coalesce(sum(total_amount) filter (where order_status <> 'cancelled'), 0),
    'average_order_value', coalesce(round(avg(total_amount) filter (where order_status <> 'cancelled'), 2), 0),
    'pending_payments', coalesce(sum(greatest(0, total_amount - amount_paid)) filter (where order_status <> 'cancelled' and payment_status in ('pending', 'partially_paid', 'failed')), 0)
  ) into v_summary
  from public.orders
  where created_at >= v_start and created_at < v_end;

  -- Collected payments & refunds inside window (reconciled)
  v_summary := v_summary || (
    select jsonb_build_object(
      'total_food_units_sold', coalesce(sum(oi.quantity), 0)
    )
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.created_at >= v_start and o.created_at < v_end and o.order_status <> 'cancelled'
  ) || (
    select jsonb_build_object(
      'cash_collected', coalesce(sum(op.amount) filter (where op.payment_method in ('cash', 'cod') and op.status in ('cash_collected', 'successful')), 0),
      'online_collected', coalesce(sum(op.amount) filter (where op.payment_method in ('razorpay', 'upi', 'card') and op.status in ('successful', 'cash_collected')), 0)
    )
    from public.order_payments op
    join public.orders o on o.id = op.order_id
    where o.created_at >= v_start and o.created_at < v_end and o.order_status <> 'cancelled'
  ) || (
    select jsonb_build_object(
      'refunded_amount', coalesce(sum(pr.amount) filter (where pr.status in ('initiated', 'processed')), 0)
    )
    from public.payment_refunds pr
    where pr.created_at >= v_start and pr.created_at < v_end
  );

  -- Time-series buckets
  if p_granularity = 'day' then
    select coalesce(jsonb_agg(row_to_json(t) order by t.bucket_key), '[]'::jsonb) into v_series
    from (
      select
        to_char(date_trunc('hour', created_at at time zone v_tz), 'HH24:00') as label,
        date_trunc('hour', created_at at time zone v_tz) as bucket_key,
        count(*) filter (where order_status <> 'cancelled') as orders,
        coalesce(sum(total_amount) filter (where order_status <> 'cancelled'), 0) as revenue
      from public.orders
      where created_at >= v_start and created_at < v_end
      group by 1, 2
    ) t;
  elsif p_granularity = 'month' then
    select coalesce(jsonb_agg(row_to_json(t) order by t.bucket_key), '[]'::jsonb) into v_series
    from (
      select
        to_char(date_trunc('day', created_at at time zone v_tz), 'DD Mon') as label,
        date_trunc('day', created_at at time zone v_tz) as bucket_key,
        count(*) filter (where order_status <> 'cancelled') as orders,
        coalesce(sum(total_amount) filter (where order_status <> 'cancelled'), 0) as revenue
      from public.orders
      where created_at >= v_start and created_at < v_end
      group by 1, 2
    ) t;
  else
    select coalesce(jsonb_agg(row_to_json(t) order by t.bucket_key), '[]'::jsonb) into v_series
    from (
      select
        to_char(date_trunc('month', created_at at time zone v_tz), 'Mon') as label,
        date_trunc('month', created_at at time zone v_tz) as bucket_key,
        count(*) filter (where order_status <> 'cancelled') as orders,
        coalesce(sum(total_amount) filter (where order_status <> 'cancelled'), 0) as revenue
      from public.orders
      where created_at >= v_start and created_at < v_end
      group by 1, 2
    ) t;
  end if;

  -- Source comparison (online, admin_pos, manual_counter)
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_sources
  from (
    select order_source::text as source, count(*) as orders, coalesce(sum(total_amount), 0) as revenue
    from public.orders
    where created_at >= v_start and created_at < v_end and order_status <> 'cancelled'
    group by order_source
  ) t;

  -- Type comparison (dine_in, takeaway, delivery)
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_types
  from (
    select order_type::text as type, count(*) as orders, coalesce(sum(total_amount), 0) as revenue
    from public.orders
    where created_at >= v_start and created_at < v_end and order_status <> 'cancelled'
    group by order_type
  ) t;

  -- Payment method breakdown
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_payments
  from (
    select op.payment_method::text as method, count(*) as count, coalesce(sum(op.amount), 0) as amount
    from public.order_payments op
    join public.orders o on o.id = op.order_id
    where o.created_at >= v_start and o.created_at < v_end
      and o.order_status <> 'cancelled'
      and op.status in ('successful', 'cash_collected')
    group by op.payment_method
  ) t;

  -- Category performance
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_categories
  from (
    select coalesce(oi.category_name, 'Uncategorized') as category, sum(oi.quantity)::integer as units_sold, coalesce(sum(oi.item_total), 0) as revenue
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.created_at >= v_start and o.created_at < v_end and o.order_status <> 'cancelled'
    group by 1
    order by revenue desc
  ) t;

  -- Top 10 best selling
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_top_items
  from (
    select oi.food_item_id, oi.food_name, sum(oi.quantity)::integer as quantity_sold, coalesce(sum(oi.item_total), 0) as revenue
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.created_at >= v_start and o.created_at < v_end and o.order_status <> 'cancelled'
    group by oi.food_item_id, oi.food_name
    order by quantity_sold desc, revenue desc
    limit 10
  ) t;

  -- Least 10 selling (including zero-sale active menu items)
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_least_items
  from (
    select
      fi.id as food_item_id,
      fi.name as food_name,
      coalesce(sum(oi.quantity) filter (where o.id is not null), 0)::integer as quantity_sold,
      coalesce(sum(oi.item_total) filter (where o.id is not null), 0) as revenue,
      max(o.created_at) filter (where o.id is not null) as last_sold_at
    from public.food_items fi
    left join public.order_items oi on oi.food_item_id = fi.id
    left join public.orders o on o.id = oi.order_id
      and o.created_at >= v_start and o.created_at < v_end
      and o.order_status <> 'cancelled'
    where fi.is_archived = false
    group by fi.id, fi.name
    order by quantity_sold asc, revenue asc
    limit 10
  ) t;

  return jsonb_build_object(
    'granularity', p_granularity,
    'window_start', v_start,
    'window_end', v_end,
    'summary', v_summary,
    'series', v_series,
    'sources', v_sources,
    'types', v_types,
    'payments', v_payments,
    'categories', v_categories,
    'top_items', v_top_items,
    'least_items', v_least_items
  );
end;
$$;

create or replace function public.get_food_sales_analytics(
  p_start_date date default (now() at time zone 'Asia/Kolkata')::date,
  p_end_date date default (now() at time zone 'Asia/Kolkata')::date
)
returns table (
  food_item_id uuid,
  food_name text,
  category_name text,
  dietary_type public.dietary_type,
  availability_status public.availability_status,
  quantity_ordered integer,
  quantity_sold integer,
  quantity_cancelled integer,
  revenue numeric,
  order_count integer,
  avg_selling_price numeric,
  last_sold_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz text := 'Asia/Kolkata';
  v_start timestamptz;
  v_end timestamptz;
begin
  if not public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]) then
    raise exception 'Unauthorized analytics query';
  end if;

  select timezone into v_tz from public.restaurant_settings where id = 1;
  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_start := (p_start_date::timestamp at time zone v_tz);
  v_end := ((p_end_date + 1)::timestamp at time zone v_tz);

  return query
  select
    fi.id,
    fi.name,
    coalesce(fc.name, 'Uncategorized'),
    fi.dietary_type,
    fi.availability_status,
    coalesce(sum(oi.quantity) filter (where o.id is not null), 0)::integer as quantity_ordered,
    coalesce(sum(oi.quantity) filter (where o.id is not null and o.order_status <> 'cancelled'), 0)::integer as quantity_sold,
    coalesce(sum(oi.quantity) filter (where o.id is not null and o.order_status = 'cancelled'), 0)::integer as quantity_cancelled,
    coalesce(sum(oi.item_total) filter (where o.id is not null and o.order_status <> 'cancelled'), 0)::numeric as revenue,
    count(distinct o.id) filter (where o.id is not null and o.order_status <> 'cancelled')::integer as order_count,
    coalesce(round(avg(oi.purchased_unit_price) filter (where o.id is not null and o.order_status <> 'cancelled'), 2), fi.current_price)::numeric as avg_selling_price,
    max(o.created_at) filter (where o.id is not null and o.order_status <> 'cancelled') as last_sold_at
  from public.food_items fi
  left join public.food_categories fc on fc.id = fi.category_id
  left join public.order_items oi on oi.food_item_id = fi.id
  left join public.orders o on o.id = oi.order_id
    and o.created_at >= v_start and o.created_at < v_end
  where fi.is_archived = false
  group by fi.id, fi.name, fc.name, fi.dietary_type, fi.availability_status, fi.current_price
  order by quantity_sold desc, revenue desc, fi.name asc;
end;
$$;

create or replace function public.get_sold_out_analytics(
  p_start_date date default ((now() at time zone 'Asia/Kolkata')::date - 30),
  p_end_date date default (now() at time zone 'Asia/Kolkata')::date
)
returns table (
  history_id uuid,
  food_item_id uuid,
  food_name text,
  current_status public.availability_status,
  new_status public.availability_status,
  reason_type public.availability_reason_type,
  unavailable_from timestamptz,
  unavailable_until timestamptz,
  unavailable_minutes integer,
  quantity_sold_before_stockout integer,
  notes text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz text := 'Asia/Kolkata';
  v_start timestamptz;
  v_end timestamptz;
begin
  if not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'Unauthorized sold-out analytics query';
  end if;

  select timezone into v_tz from public.restaurant_settings where id = 1;
  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_start := (p_start_date::timestamp at time zone v_tz);
  v_end := ((p_end_date + 1)::timestamp at time zone v_tz);

  return query
  select
    fah.id,
    fi.id,
    fi.name,
    fi.availability_status,
    fah.new_status,
    fah.reason_type,
    fah.unavailable_from,
    fah.unavailable_until,
    coalesce(round(extract(epoch from (coalesce(fah.unavailable_until, now()) - fah.unavailable_from)) / 60.0)::integer, 0) as unavailable_minutes,
    fah.quantity_sold_before_stockout,
    fah.notes
  from public.food_availability_history fah
  join public.food_items fi on fi.id = fah.food_item_id
  where fah.new_status <> 'available'
    and fah.created_at >= v_start and fah.created_at < v_end
  order by fah.created_at desc;
end;
$$;
