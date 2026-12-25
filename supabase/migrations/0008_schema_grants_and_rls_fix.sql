-- ============================================================================
-- 0008_schema_grants_and_rls_fix.sql
-- Restore standard Supabase schema/table/sequence/function GRANT privileges for
-- anon & authenticated roles (while preserving strict RLS on every table),
-- ensure key menu policies exist, and ensure a default 'General' category.
-- ============================================================================

-- 1. Ensure Row Level Security is enabled on all 36 public tables before grants
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array[
    'profiles',
    'user_roles',
    'staff',
    'audit_logs',
    'restaurants',
    'restaurant_settings',
    'restaurant_tables',
    'food_categories',
    'food_items',
    'food_customizations',
    'food_price_history',
    'food_availability_history',
    'favorite_foods',
    'carts',
    'cart_items',
    'addresses',
    'coupons',
    'coupon_usage',
    'daily_token_counters',
    'orders',
    'order_items',
    'order_payments',
    'payment_transactions',
    'payment_refunds',
    'order_status_history',
    'kitchen_orders',
    'delivery_agents',
    'delivery_assignments',
    'reviews',
    'notifications',
    'inventory_items',
    'food_ingredients',
    'inventory_movements',
    'daily_sales_summary',
    'monthly_sales_summary',
    'yearly_sales_summary'
  ]
  loop
    execute format('alter table public.%I enable row level security', v_tbl);
  end loop;
end $$;

-- 2. Standard Supabase schema, table, sequence & function privileges
grant usage on schema public to anon, authenticated, service_role;

grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- 3. Ensure food_categories & food_items policies exist idempotently
do $$ begin
  create policy "categories_select" on public.food_categories
    for select using (
      is_active = true
      or public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[])
    );
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "categories_admin_manage" on public.food_categories
    for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
    with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "food_items_select" on public.food_items
    for select using (
      is_archived = false
      or public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[])
    );
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "food_items_admin_manage" on public.food_items
    for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
    with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));
exception when duplicate_object then null; end $$;

-- 4. Ensure at least one default category exists for dishes saved without selecting a category
insert into public.food_categories (name, slug, description, sort_order, is_active)
values ('General', 'general', 'Default menu category', 100, true)
on conflict (slug) do update set is_active = true;
