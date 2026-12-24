-- ============================================================================
-- 0004_inventory_and_analytics_summaries.sql
-- Inventory, Recipes, Idempotent Movements, Daily/Monthly/Yearly Summaries
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 30. inventory_items
-- ----------------------------------------------------------------------------
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sku text unique,
  unit text not null default 'kg' check (unit in ('kg', 'g', 'l', 'ml', 'pcs')),
  current_stock numeric(12,3) not null default 0 check (current_stock >= 0),
  reorder_level numeric(12,3) not null default 5 check (reorder_level >= 0),
  cost_per_unit numeric(10,2) not null default 0 check (cost_per_unit >= 0),
  supplier_name text,
  supplier_contact text,
  is_active boolean not null default true,
  last_restocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_inventory_items_updated_at
  before update on public.inventory_items
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 31. food_ingredients (Recipe quantities per dish unit)
-- ----------------------------------------------------------------------------
create table if not exists public.food_ingredients (
  id uuid primary key default gen_random_uuid(),
  food_item_id uuid not null references public.food_items(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  quantity_required numeric(12,3) not null check (quantity_required > 0),
  unique (food_item_id, inventory_item_id)
);

create index if not exists idx_food_ingredients_food on public.food_ingredients(food_item_id);
create index if not exists idx_food_ingredients_inv on public.food_ingredients(inventory_item_id);

-- ----------------------------------------------------------------------------
-- 32. inventory_movements (Auditable + Idempotent)
-- ----------------------------------------------------------------------------
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  movement_type public.inventory_movement_type not null,
  quantity_delta numeric(12,3) not null,
  balance_after numeric(12,3) not null check (balance_after >= 0),
  reference_order_id uuid references public.orders(id) on delete set null,
  idempotency_key text unique,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_inv_movements_item on public.inventory_movements(inventory_item_id, created_at desc);
create index if not exists idx_inv_movements_order on public.inventory_movements(reference_order_id);

-- ----------------------------------------------------------------------------
-- 33. Sales Summary Tables (Daily, Monthly, Yearly) + Reconciled Refresh
-- ----------------------------------------------------------------------------
create table if not exists public.daily_sales_summary (
  summary_date date primary key,
  total_orders integer not null default 0,
  completed_orders integer not null default 0,
  cancelled_orders integer not null default 0,
  total_food_units integer not null default 0,
  gross_sales numeric(12,2) not null default 0,
  discounts numeric(12,2) not null default 0,
  taxes numeric(12,2) not null default 0,
  delivery_charges numeric(12,2) not null default 0,
  net_sales numeric(12,2) not null default 0,
  cash_collected numeric(12,2) not null default 0,
  online_collected numeric(12,2) not null default 0,
  pending_payments numeric(12,2) not null default 0,
  refunded_amount numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.monthly_sales_summary (
  summary_month date primary key, -- stored as first day of month (YYYY-MM-01)
  total_orders integer not null default 0,
  completed_orders integer not null default 0,
  cancelled_orders integer not null default 0,
  total_food_units integer not null default 0,
  gross_sales numeric(12,2) not null default 0,
  discounts numeric(12,2) not null default 0,
  taxes numeric(12,2) not null default 0,
  delivery_charges numeric(12,2) not null default 0,
  net_sales numeric(12,2) not null default 0,
  cash_collected numeric(12,2) not null default 0,
  online_collected numeric(12,2) not null default 0,
  pending_payments numeric(12,2) not null default 0,
  refunded_amount numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.yearly_sales_summary (
  summary_year integer primary key,
  total_orders integer not null default 0,
  completed_orders integer not null default 0,
  cancelled_orders integer not null default 0,
  total_food_units integer not null default 0,
  gross_sales numeric(12,2) not null default 0,
  discounts numeric(12,2) not null default 0,
  taxes numeric(12,2) not null default 0,
  delivery_charges numeric(12,2) not null default 0,
  net_sales numeric(12,2) not null default 0,
  cash_collected numeric(12,2) not null default 0,
  online_collected numeric(12,2) not null default 0,
  pending_payments numeric(12,2) not null default 0,
  refunded_amount numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Helper: Sync availability history & auto-stockout checks
-- ----------------------------------------------------------------------------
create or replace function public.set_food_availability(
  p_food_item_id uuid,
  p_new_status public.availability_status,
  p_reason_type public.availability_reason_type default 'manual',
  p_notes text default null,
  p_actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_status public.availability_status;
  v_sold_today integer := 0;
  v_tz text := 'Asia/Kolkata';
  v_today_start timestamptz;
begin
  select timezone into v_tz from public.restaurant_settings where id = 1;
  v_today_start := date_trunc('day', now() at time zone coalesce(v_tz, 'Asia/Kolkata')) at time zone coalesce(v_tz, 'Asia/Kolkata');

  select availability_status into v_old_status
  from public.food_items
  where id = p_food_item_id
  for update;

  if not found or v_old_status = p_new_status then
    return;
  end if;

  if p_new_status <> 'available' then
    select coalesce(sum(oi.quantity), 0)::integer into v_sold_today
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.food_item_id = p_food_item_id
      and o.created_at >= v_today_start
      and o.order_status <> 'cancelled';

    insert into public.food_availability_history (
      food_item_id, previous_status, new_status, reason_type, unavailable_from,
      quantity_sold_before_stockout, notes, changed_by
    ) values (
      p_food_item_id, v_old_status, p_new_status, p_reason_type, now(),
      v_sold_today, p_notes, coalesce(p_actor_id, auth.uid())
    );
  else
    -- Close the latest open unavailability window
    update public.food_availability_history
    set unavailable_until = now()
    where id = (
      select id from public.food_availability_history
      where food_item_id = p_food_item_id and unavailable_until is null
      order by created_at desc limit 1
    );

    insert into public.food_availability_history (
      food_item_id, previous_status, new_status, reason_type, notes, changed_by
    ) values (
      p_food_item_id, v_old_status, p_new_status, p_reason_type, p_notes, coalesce(p_actor_id, auth.uid())
    );
  end if;

  update public.food_items
  set availability_status = p_new_status
  where id = p_food_item_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Idempotent Inventory Deduction for Orders (concurrency-safe via FOR UPDATE)
-- ----------------------------------------------------------------------------
create or replace function public.deduct_order_inventory(
  p_order_id uuid,
  p_actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auto_deduct boolean;
  v_auto_oos boolean;
  v_rec record;
  v_new_stock numeric(12,3);
  v_idem_key text;
  v_food_rec record;
begin
  select auto_deduct_inventory, auto_mark_out_of_stock
  into v_auto_deduct, v_auto_oos
  from public.restaurant_settings where id = 1;

  if not coalesce(v_auto_deduct, false) then
    return;
  end if;

  -- Deduct dish-level tracked stock quantity if enabled
  for v_food_rec in
    select oi.food_item_id, sum(oi.quantity)::integer as total_qty, fi.track_inventory, fi.available_quantity, fi.name
    from public.order_items oi
    join public.food_items fi on fi.id = oi.food_item_id
    where oi.order_id = p_order_id and oi.food_item_id is not null
    group by oi.food_item_id, fi.track_inventory, fi.available_quantity, fi.name
  loop
    if v_food_rec.track_inventory and v_food_rec.available_quantity is not null then
      update public.food_items
      set available_quantity = greatest(0, available_quantity - v_food_rec.total_qty)
      where id = v_food_rec.food_item_id
      returning available_quantity into v_new_stock;

      if v_auto_oos and coalesce(v_new_stock, 1) <= 0 then
        perform public.set_food_availability(
          v_food_rec.food_item_id,
          'out_of_stock',
          'inventory_stockout',
          'Auto-marked out of stock after order ' || p_order_id::text,
          p_actor_id
        );
        insert into public.notifications (target_role, title, message, link)
        values ('admin', 'Dish Out of Stock', v_food_rec.name || ' reached 0 stock.', '/admin/menu');
      end if;
    end if;
  end loop;

  -- Deduct ingredient-level inventory idempotently
  for v_rec in
    select
      fi_ing.inventory_item_id,
      sum(oi.quantity * fi_ing.quantity_required) as total_needed
    from public.order_items oi
    join public.food_ingredients fi_ing on fi_ing.food_item_id = oi.food_item_id
    where oi.order_id = p_order_id
    group by fi_ing.inventory_item_id
  loop
    v_idem_key := 'deduct_' || p_order_id::text || '_' || v_rec.inventory_item_id::text;

    if exists (select 1 from public.inventory_movements where idempotency_key = v_idem_key) then
      continue;
    end if;

    select current_stock into v_new_stock
    from public.inventory_items
    where id = v_rec.inventory_item_id
    for update;

    v_new_stock := greatest(0, coalesce(v_new_stock, 0) - v_rec.total_needed);

    update public.inventory_items
    set current_stock = v_new_stock
    where id = v_rec.inventory_item_id;

    insert into public.inventory_movements (
      inventory_item_id, movement_type, quantity_delta, balance_after,
      reference_order_id, idempotency_key, notes, created_by
    ) values (
      v_rec.inventory_item_id, 'order_deduction', -v_rec.total_needed, v_new_stock,
      p_order_id, v_idem_key, 'Automatic order deduction', coalesce(p_actor_id, auth.uid())
    );

    -- Check low stock & optionally mark dependent dishes out of stock
    declare
      v_item_name text;
      v_reorder numeric(12,3);
      v_dep_food record;
    begin
      select name, reorder_level into v_item_name, v_reorder
      from public.inventory_items where id = v_rec.inventory_item_id;

      if v_new_stock <= v_reorder then
        insert into public.notifications (target_role, title, message, link)
        values ('admin', 'Low Inventory Alert', v_item_name || ' is low (' || v_new_stock || ' left).', '/admin/inventory');
      end if;

      if v_auto_oos then
        for v_dep_food in
          select fi.id, fi.name
          from public.food_ingredients fig
          join public.food_items fi on fi.id = fig.food_item_id
          where fig.inventory_item_id = v_rec.inventory_item_id
            and fig.quantity_required > v_new_stock
            and fi.availability_status = 'available'
        loop
          perform public.set_food_availability(
            v_dep_food.id,
            'out_of_stock',
            'inventory_stockout',
            'Insufficient ingredient: ' || v_item_name,
            p_actor_id
          );
          insert into public.notifications (target_role, title, message, link)
          values ('admin', 'Auto Sold-Out Item', v_dep_food.name || ' marked out of stock due to low ' || v_item_name, '/admin/menu');
        end loop;
      end if;
    end;
  end loop;
end;
$$;
