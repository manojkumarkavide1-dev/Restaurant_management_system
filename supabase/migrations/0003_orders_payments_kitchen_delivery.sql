-- ============================================================================
-- 0003_orders_payments_kitchen_delivery.sql
-- Coupons, Orders, Order Items, Payments, Refunds, Kitchen Orders, Delivery, Reviews, Notifications
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 17. coupons & 18. coupon_usage
-- ----------------------------------------------------------------------------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,
  discount_type public.coupon_discount_type not null default 'percentage',
  discount_value numeric(10,2) not null check (discount_value > 0),
  max_discount numeric(10,2) check (max_discount is null or max_discount >= 0),
  min_order_value numeric(10,2) not null default 0 check (min_order_value >= 0),
  scope public.coupon_scope not null default 'all',
  target_category_id uuid references public.food_categories(id) on delete set null,
  target_food_item_id uuid references public.food_items(id) on delete set null,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  per_customer_limit integer not null default 1 check (per_customer_limit > 0),
  times_used integer not null default 0 check (times_used >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_coupons_updated_at
  before update on public.coupons
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Atomic daily token counter (IST business day)
-- ----------------------------------------------------------------------------
create table if not exists public.daily_token_counters (
  business_date date primary key,
  last_token integer not null default 0
);

create or replace function public.next_order_identifiers(p_timezone text default 'Asia/Kolkata')
returns table (order_number text, token_number text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
  v_seq integer;
begin
  v_date := (now() at time zone coalesce(p_timezone, 'Asia/Kolkata'))::date;

  insert into public.daily_token_counters (business_date, last_token)
  values (v_date, 1)
  on conflict (business_date)
  do update set last_token = public.daily_token_counters.last_token + 1
  returning last_token into v_seq;

  order_number := 'ORD-' || to_char(v_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');
  token_number := 'T-' || lpad(v_seq::text, 3, '0');
  return next;
end;
$$;

-- ----------------------------------------------------------------------------
-- 19. orders (Centralized Online + POS + Manual Counter Orders)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  token_number text not null,
  customer_id uuid references public.profiles(id) on delete set null,
  guest_name text not null default 'Walk-in Guest',
  guest_phone text,
  guest_email text,
  order_source public.order_source not null default 'online',
  order_type public.order_type not null default 'delivery',
  table_id uuid references public.restaurant_tables(id) on delete set null,
  table_number text,
  guest_count integer check (guest_count is null or guest_count > 0),
  pickup_time timestamptz,
  delivery_address_snapshot jsonb,
  subtotal numeric(10,2) not null check (subtotal >= 0),
  discount_amount numeric(10,2) not null default 0 check (discount_amount >= 0),
  coupon_id uuid references public.coupons(id) on delete set null,
  coupon_code text,
  tax_amount numeric(10,2) not null default 0 check (tax_amount >= 0),
  delivery_charge numeric(10,2) not null default 0 check (delivery_charge >= 0),
  total_amount numeric(10,2) not null check (total_amount >= 0),
  amount_paid numeric(10,2) not null default 0 check (amount_paid >= 0),
  payment_method public.payment_method not null default 'cod',
  payment_status public.payment_status not null default 'pending',
  order_status public.order_status not null default 'placed',
  special_instructions text,
  cancellation_reason text,
  idempotency_key text unique,
  estimated_delivery_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  cancelled_at timestamptz
);

create index if not exists idx_orders_customer on public.orders(customer_id, created_at desc);
create index if not exists idx_orders_analytics on public.orders(created_at desc, order_status, order_source, order_type);
create index if not exists idx_orders_status on public.orders(order_status, created_at desc);
create index if not exists idx_orders_payment_status on public.orders(payment_status, created_at desc);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create table if not exists public.coupon_usage (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  discount_applied numeric(10,2) not null check (discount_applied >= 0),
  used_at timestamptz not null default now(),
  unique (order_id, coupon_id)
);

-- ----------------------------------------------------------------------------
-- 20. order_items (Immutable historical snapshots)
-- ----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  food_item_id uuid references public.food_items(id) on delete set null,
  food_name text not null,
  category_name text,
  dietary_type public.dietary_type not null default 'veg',
  purchased_unit_price numeric(10,2) not null check (purchased_unit_price >= 0),
  customization_total numeric(10,2) not null default 0 check (customization_total >= 0),
  quantity integer not null check (quantity > 0),
  customizations jsonb not null default '[]'::jsonb,
  special_instructions text,
  item_total numeric(10,2) not null check (item_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items(order_id);
create index if not exists idx_order_items_food_date on public.order_items(food_item_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 21. order_payments, 22. payment_transactions, 23. payment_refunds
-- ----------------------------------------------------------------------------
create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_method public.payment_method not null,
  amount numeric(10,2) not null check (amount > 0),
  status public.payment_status not null default 'pending',
  reference_number text,
  collected_by uuid references public.profiles(id) on delete set null,
  collected_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_payments_order on public.order_payments(order_id);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_payment_id uuid references public.order_payments(id) on delete set null,
  gateway text not null default 'razorpay' check (gateway in ('razorpay', 'manual')),
  gateway_order_id text unique,
  gateway_payment_id text unique,
  gateway_signature text,
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'INR',
  status public.payment_status not null default 'pending',
  failure_reason text,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_tx_order on public.payment_transactions(order_id);

create trigger trg_payment_tx_updated_at
  before update on public.payment_transactions
  for each row execute function public.set_updated_at();

create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  transaction_id uuid references public.payment_transactions(id) on delete set null,
  gateway_refund_id text,
  amount numeric(10,2) not null check (amount > 0),
  reason text not null,
  status text not null default 'initiated' check (status in ('initiated', 'processed', 'failed')),
  initiated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_refunds_order on public.payment_refunds(order_id);

-- ----------------------------------------------------------------------------
-- 24. order_status_history
-- ----------------------------------------------------------------------------
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  changed_by uuid references public.profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_status_history_order on public.order_status_history(order_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 25. kitchen_orders (KDS ticket queue)
-- ----------------------------------------------------------------------------
create table if not exists public.kitchen_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  token_number text not null,
  kitchen_status public.kitchen_status not null default 'new',
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  started_preparing_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kitchen_orders_status on public.kitchen_orders(kitchen_status, created_at asc);

create trigger trg_kitchen_orders_updated_at
  before update on public.kitchen_orders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 26. delivery_agents & 27. delivery_assignments
-- ----------------------------------------------------------------------------
create table if not exists public.delivery_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  full_name text not null,
  mobile text not null,
  email text not null,
  avatar_url text,
  vehicle_type text not null default 'bike' check (vehicle_type in ('bike', 'scooter', 'car', 'bicycle')),
  vehicle_registration text not null default '',
  is_active boolean not null default true,
  is_available boolean not null default false,
  gps_consent_granted boolean not null default false,
  current_lat double precision,
  current_lng double precision,
  location_updated_at timestamptz,
  total_deliveries integer not null default 0 check (total_deliveries >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_delivery_agents_updated_at
  before update on public.delivery_agents
  for each row execute function public.set_updated_at();

create table if not exists public.delivery_assignments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  agent_id uuid not null references public.delivery_agents(id) on delete restrict,
  assigned_by uuid references public.profiles(id) on delete set null,
  status public.delivery_status not null default 'assigned',
  assigned_at timestamptz not null default now(),
  accepted_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_assignments_agent on public.delivery_assignments(agent_id, status);

create trigger trg_delivery_assignments_updated_at
  before update on public.delivery_assignments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 28. reviews & 29. notifications
-- ----------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  food_item_id uuid references public.food_items(id) on delete set null,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  unique (order_id, food_item_id, customer_id)
);

create index if not exists idx_reviews_food on public.reviews(food_item_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references public.profiles(id) on delete cascade,
  target_role public.app_role,
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  title text not null,
  message text not null,
  link text,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications(recipient_user_id, is_read, created_at desc);
create index if not exists idx_notifications_role on public.notifications(target_role, is_read, created_at desc);
