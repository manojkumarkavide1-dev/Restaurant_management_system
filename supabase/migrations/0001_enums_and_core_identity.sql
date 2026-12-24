-- ============================================================================
-- 0001_enums_and_core_identity.sql
-- Extensions, Enums, Identity, RBAC (6 Roles), Staff, Restaurant Settings, Audit Logs
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum (
    'customer',
    'super_admin',
    'admin',
    'cashier',
    'kitchen_staff',
    'delivery_agent'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.dietary_type as enum ('veg', 'non_veg', 'egg');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.availability_status as enum (
    'available',
    'out_of_stock',
    'temporarily_unavailable',
    'scheduled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_source as enum ('online', 'admin_pos', 'manual_counter');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_type as enum ('dine_in', 'takeaway', 'delivery');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'placed',
    'confirmed',
    'preparing',
    'ready',
    'out_for_delivery',
    'delivered',
    'picked_up',
    'completed',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.kitchen_status as enum (
    'new',
    'accepted',
    'preparing',
    'ready',
    'completed',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum (
    'razorpay',
    'cod',
    'cash',
    'upi',
    'card'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum (
    'pending',
    'successful',
    'failed',
    'partially_paid',
    'cash_collected',
    'refund_initiated',
    'partially_refunded',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.delivery_status as enum (
    'assigned',
    'accepted',
    'picked_up',
    'out_for_delivery',
    'delivered',
    'reassigned',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.inventory_movement_type as enum (
    'addition',
    'order_deduction',
    'adjustment',
    'wastage',
    'reversal'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.availability_reason_type as enum (
    'manual',
    'inventory_stockout',
    'scheduled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.coupon_discount_type as enum ('percentage', 'fixed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.coupon_scope as enum ('all', 'first_order', 'category', 'food_item');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- Generic updated_at trigger helper
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  mobile text,
  email text not null,
  avatar_url text,
  loyalty_points integer not null default 0 check (loyalty_points >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. user_roles (RBAC source of truth)
-- ----------------------------------------------------------------------------
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create index if not exists idx_user_roles_user_id on public.user_roles(user_id);
create index if not exists idx_user_roles_role on public.user_roles(role);

-- ----------------------------------------------------------------------------
-- 3. staff
-- ----------------------------------------------------------------------------
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  employee_code text unique,
  designation text not null default 'Staff',
  shift_name text not null default 'General',
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  hired_at date default current_date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_staff_updated_at
  before update on public.staff
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Security Definer Role Helpers (prevent RLS recursion)
-- ----------------------------------------------------------------------------
create or replace function public.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid()
      and ur.role = required_role
      and p.is_active = true
  );
$$;

create or replace function public.has_any_role(required_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid()
      and ur.role = any(required_roles)
      and p.is_active = true
  );
$$;

create or replace function public.current_user_roles()
returns public.app_role[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(ur.role), array[]::public.app_role[])
  from public.user_roles ur
  where ur.user_id = auth.uid();
$$;

-- Prevent non-super-admins from tampering with loyalty_points or is_active on profiles
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    new.is_active = old.is_active;
    new.loyalty_points = old.loyalty_points;
  end if;
  return new;
end;
$$;

create trigger trg_protect_profile_columns
  before update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- Auto-create profile + customer role on Supabase Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, mobile, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'user'), '@', 1)),
    new.raw_user_meta_data ->> 'mobile',
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 4. restaurants & 5. restaurant_settings
-- ----------------------------------------------------------------------------
create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.restaurant_settings (
  id integer primary key default 1 check (id = 1),
  restaurant_id uuid references public.restaurants(id) on delete set null,
  name text not null default 'Spice & Ember Kitchen',
  tagline text not null default 'Freshly cooked, served hot to your table or doorstep.',
  description text not null default 'Authentic regional & contemporary cuisine prepared fresh daily.',
  logo_url text,
  banner_url text,
  contact_number text not null default '+91 98765 43210',
  email text not null default 'hello@spiceandember.com',
  address text not null default '12 MG Road, Indiranagar, Bengaluru 560038',
  opening_time text not null default '09:00',
  closing_time text not null default '23:00',
  opening_hours jsonb not null default '{
    "monday": {"open": "09:00", "close": "23:00", "closed": false},
    "tuesday": {"open": "09:00", "close": "23:00", "closed": false},
    "wednesday": {"open": "09:00", "close": "23:00", "closed": false},
    "thursday": {"open": "09:00", "close": "23:00", "closed": false},
    "friday": {"open": "09:00", "close": "23:30", "closed": false},
    "saturday": {"open": "09:00", "close": "23:30", "closed": false},
    "sunday": {"open": "09:00", "close": "23:30", "closed": false}
  }'::jsonb,
  holidays jsonb not null default '[]'::jsonb,
  is_open boolean not null default true,
  delivery_charge numeric(10,2) not null default 40.00 check (delivery_charge >= 0),
  free_delivery_above numeric(10,2) default 499.00 check (free_delivery_above is null or free_delivery_above >= 0),
  min_order_value numeric(10,2) not null default 100.00 check (min_order_value >= 0),
  prep_time_minutes integer not null default 25 check (prep_time_minutes > 0),
  currency_code text not null default 'INR',
  currency_symbol text not null default '₹',
  tax_rate_percent numeric(5,2) not null default 5.00 check (tax_rate_percent >= 0 and tax_rate_percent <= 50),
  timezone text not null default 'Asia/Kolkata',
  theme_primary_color text not null default '#D95D24',
  theme_accent_color text not null default '#B91C1C',
  social_links jsonb not null default '{"instagram": "", "facebook": "", "twitter": "", "website": ""}'::jsonb,
  auto_deduct_inventory boolean not null default true,
  auto_mark_out_of_stock boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger trg_restaurant_settings_updated_at
  before update on public.restaurant_settings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. restaurant_tables (Dine-in table & QR code management)
-- ----------------------------------------------------------------------------
create table if not exists public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  table_number text not null unique,
  label text,
  capacity integer not null default 4 check (capacity > 0),
  qr_token text not null unique default encode(gen_random_bytes(12), 'hex'),
  status text not null default 'available' check (status in ('available', 'occupied', 'reserved')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_restaurant_tables_updated_at
  before update on public.restaurant_tables
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. audit_logs
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id);

create or replace function public.write_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_before_data jsonb default null,
  p_after_data jsonb default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select string_agg(role::text, ',') into v_role
  from public.user_roles
  where user_id = auth.uid();

  insert into public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, before_data, after_data, metadata
  ) values (
    auth.uid(), coalesce(v_role, 'system'), p_action, p_entity_type, p_entity_id, p_before_data, p_after_data, p_metadata
  );
end;
$$;
