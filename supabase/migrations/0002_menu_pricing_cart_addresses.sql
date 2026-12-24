-- ============================================================================
-- 0002_menu_pricing_cart_addresses.sql
-- Food Categories, Food Items, Customizations, Price History, Availability History,
-- Favourites, Carts, Addresses
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 8. food_categories
-- ----------------------------------------------------------------------------
create table if not exists public.food_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_food_categories_updated_at
  before update on public.food_categories
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. food_items
-- ----------------------------------------------------------------------------
create table if not exists public.food_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.food_categories(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text not null default '',
  image_url text,
  dietary_type public.dietary_type not null default 'veg',
  current_price numeric(10,2) not null check (current_price >= 0),
  original_price numeric(10,2) check (original_price is null or original_price >= 0),
  prep_time_minutes integer not null default 15 check (prep_time_minutes > 0),
  available_quantity integer check (available_quantity is null or available_quantity >= 0),
  track_inventory boolean not null default false,
  availability_status public.availability_status not null default 'available',
  schedule_window jsonb,
  is_popular boolean not null default false,
  is_todays_special boolean not null default false,
  is_customizable boolean not null default false,
  offer_label text,
  spice_level text default 'medium' check (spice_level in ('mild', 'medium', 'hot')),
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_food_items_cat_avail
  on public.food_items(category_id, availability_status)
  where is_archived = false;
create index if not exists idx_food_items_dietary
  on public.food_items(dietary_type, availability_status)
  where is_archived = false;
create index if not exists idx_food_items_name_trgm
  on public.food_items using gin (name gin_trgm_ops);

create trigger trg_food_items_updated_at
  before update on public.food_items
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. food_customizations
-- ----------------------------------------------------------------------------
create table if not exists public.food_customizations (
  id uuid primary key default gen_random_uuid(),
  food_item_id uuid not null references public.food_items(id) on delete cascade,
  group_name text not null,
  option_name text not null,
  selection_type text not null default 'single' check (selection_type in ('single', 'multiple')),
  is_required boolean not null default false,
  additional_price numeric(10,2) not null default 0 check (additional_price >= 0),
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_food_customizations_item on public.food_customizations(food_item_id);

-- ----------------------------------------------------------------------------
-- 11. food_price_history (Immediate, bulk, and scheduled price audit)
-- ----------------------------------------------------------------------------
create table if not exists public.food_price_history (
  id uuid primary key default gen_random_uuid(),
  food_item_id uuid not null references public.food_items(id) on delete cascade,
  previous_price numeric(10,2) not null check (previous_price >= 0),
  new_price numeric(10,2) not null check (new_price >= 0),
  effective_from timestamptz not null default now(),
  status text not null default 'applied' check (status in ('applied', 'scheduled', 'cancelled')),
  reason text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_food_price_history_item on public.food_price_history(food_item_id, created_at desc);
create index if not exists idx_food_price_history_sched on public.food_price_history(status, effective_from) where status = 'scheduled';

-- Auto-record immediate price changes on food_items
create or replace function public.log_food_price_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.current_price is distinct from old.current_price then
    insert into public.food_price_history (
      food_item_id, previous_price, new_price, effective_from, status, reason, updated_by
    ) values (
      new.id, old.current_price, new.current_price, now(), 'applied', 'Direct price update', auth.uid()
    );
  end if;
  return new;
end;
$$;

create trigger trg_food_price_change
  after update of current_price on public.food_items
  for each row execute function public.log_food_price_change();

-- ----------------------------------------------------------------------------
-- 12. food_availability_history (Sold-out & unavailability audit)
-- ----------------------------------------------------------------------------
create table if not exists public.food_availability_history (
  id uuid primary key default gen_random_uuid(),
  food_item_id uuid not null references public.food_items(id) on delete cascade,
  previous_status public.availability_status not null,
  new_status public.availability_status not null,
  reason_type public.availability_reason_type not null default 'manual',
  unavailable_from timestamptz,
  unavailable_until timestamptz,
  quantity_sold_before_stockout integer not null default 0,
  notes text,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_food_avail_hist_item on public.food_availability_history(food_item_id, created_at desc);
create index if not exists idx_food_avail_hist_dates on public.food_availability_history(unavailable_from, unavailable_until);

-- ----------------------------------------------------------------------------
-- 13. favorite_foods
-- ----------------------------------------------------------------------------
create table if not exists public.favorite_foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  food_item_id uuid not null references public.food_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, food_item_id)
);

-- ----------------------------------------------------------------------------
-- 14. carts & 15. cart_items
-- ----------------------------------------------------------------------------
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  order_type public.order_type not null default 'delivery',
  coupon_code text,
  updated_at timestamptz not null default now()
);

create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  food_item_id uuid not null references public.food_items(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  selected_customizations jsonb not null default '[]'::jsonb,
  special_instructions text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cart_items_cart on public.cart_items(cart_id);

create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 16. addresses
-- ----------------------------------------------------------------------------
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  mobile text not null,
  address_line text not null,
  landmark text,
  city text not null,
  pin_code text not null,
  lat double precision,
  lng double precision,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_addresses_user on public.addresses(user_id);

create trigger trg_addresses_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();
