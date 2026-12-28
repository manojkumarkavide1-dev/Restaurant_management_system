-- ============================================================================
-- 0005_rls_and_storage_policies.sql
-- Comprehensive Row Level Security (6 Roles), Storage Buckets, Realtime Publication
-- ============================================================================

-- Enable RLS on every table
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.staff enable row level security;
alter table public.audit_logs enable row level security;
alter table public.restaurants enable row level security;
alter table public.restaurant_settings enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.food_categories enable row level security;
alter table public.food_items enable row level security;
alter table public.food_customizations enable row level security;
alter table public.food_price_history enable row level security;
alter table public.food_availability_history enable row level security;
alter table public.favorite_foods enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.addresses enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_usage enable row level security;
alter table public.daily_token_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_payments enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_refunds enable row level security;
alter table public.order_status_history enable row level security;
alter table public.kitchen_orders enable row level security;
alter table public.delivery_agents enable row level security;
alter table public.delivery_assignments enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.inventory_items enable row level security;
alter table public.food_ingredients enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.daily_sales_summary enable row level security;
alter table public.monthly_sales_summary enable row level security;
alter table public.yearly_sales_summary enable row level security;

-- ----------------------------------------------------------------------------
-- profiles
-- ----------------------------------------------------------------------------
create policy "profiles_select" on public.profiles
  for select using (
    id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
  );

create policy "profiles_update_own" on public.profiles
  for update using (
    id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
  );

-- ----------------------------------------------------------------------------
-- user_roles (Only Super Admin manages roles)
-- ----------------------------------------------------------------------------
create policy "user_roles_select" on public.user_roles
  for select using (
    user_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
  );

create policy "user_roles_super_admin_all" on public.user_roles
  for all using (public.has_role('super_admin'))
  with check (public.has_role('super_admin'));

-- ----------------------------------------------------------------------------
-- staff & audit_logs
-- ----------------------------------------------------------------------------
create policy "staff_select" on public.staff
  for select using (
    user_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
  );

create policy "staff_super_admin_manage" on public.staff
  for all using (public.has_role('super_admin'))
  with check (public.has_role('super_admin'));

create policy "audit_logs_select_admins" on public.audit_logs
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

-- ----------------------------------------------------------------------------
-- restaurants, restaurant_settings, restaurant_tables
-- ----------------------------------------------------------------------------
create policy "restaurants_public_select" on public.restaurants
  for select using (true);

create policy "restaurants_admin_manage" on public.restaurants
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "settings_public_select" on public.restaurant_settings
  for select using (true);

create policy "settings_admin_update" on public.restaurant_settings
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "tables_public_select" on public.restaurant_tables
  for select using (is_active = true or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]));

create policy "tables_staff_update" on public.restaurant_tables
  for update using (public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[]));

create policy "tables_admin_insert_delete" on public.restaurant_tables
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

-- ----------------------------------------------------------------------------
-- food_categories, food_items, food_customizations, price & availability history
-- ----------------------------------------------------------------------------
create policy "categories_select" on public.food_categories
  for select using (is_active = true or public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[]));

create policy "categories_admin_manage" on public.food_categories
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "food_items_select" on public.food_items
  for select using (is_archived = false or public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[]));

create policy "food_items_admin_manage" on public.food_items
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "food_customizations_select" on public.food_customizations
  for select using (true);

create policy "food_customizations_admin_manage" on public.food_customizations
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "price_history_admin_select" on public.food_price_history
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "price_history_admin_insert" on public.food_price_history
  for insert with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "avail_history_admin_select" on public.food_availability_history
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

-- ----------------------------------------------------------------------------
-- favorite_foods, carts, cart_items, addresses (Customer own data)
-- ----------------------------------------------------------------------------
create policy "favorite_foods_own" on public.favorite_foods
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "carts_own" on public.carts
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "cart_items_own" on public.cart_items
  for all using (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  )
  with check (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );

create policy "addresses_own_or_admin" on public.addresses
  for select using (
    user_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
  );

create policy "addresses_customer_write" on public.addresses
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- coupons & coupon_usage
-- ----------------------------------------------------------------------------
create policy "coupons_select" on public.coupons
  for select using (
    (is_active = true and (expires_at is null or expires_at > now()))
    or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
  );

create policy "coupons_admin_manage" on public.coupons
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "coupon_usage_select" on public.coupon_usage
  for select using (
    user_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
  );

-- ----------------------------------------------------------------------------
-- orders, order_items, order_status_history (Mutations go via SECURITY DEFINER RPCs)
-- Non-recursive SECURITY DEFINER helpers prevent orders <-> delivery_assignments cycles
-- ----------------------------------------------------------------------------
create or replace function public.is_order_assigned_to_current_agent(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.delivery_assignments da
    join public.delivery_agents dag on dag.id = da.agent_id
    where da.order_id = p_order_id
      and dag.user_id = auth.uid()
      and da.status <> 'cancelled'
  );
$$;

create or replace function public.is_current_customer_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.orders o
    where o.id = p_order_id
      and o.customer_id = auth.uid()
  );
$$;

create or replace function public.is_current_user_delivery_agent(p_agent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.delivery_agents dag
    where dag.id = p_agent_id
      and dag.user_id = auth.uid()
  );
$$;

create or replace function public.is_delivery_agent_for_current_customer(p_agent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.delivery_assignments da
    join public.orders o on o.id = da.order_id
    where da.agent_id = p_agent_id
      and o.customer_id = auth.uid()
  );
$$;

create policy "orders_select" on public.orders
  for select using (
    customer_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[])
    or (
      public.has_role('delivery_agent')
      and public.is_order_assigned_to_current_agent(orders.id)
    )
  );

create policy "order_items_select" on public.order_items
  for select using (
    exists (select 1 from public.orders o where o.id = order_items.order_id)
  );

create policy "order_status_history_select" on public.order_status_history
  for select using (
    exists (select 1 from public.orders o where o.id = order_status_history.order_id)
  );

-- ----------------------------------------------------------------------------
-- payments, payment_transactions, payment_refunds
-- ----------------------------------------------------------------------------
create policy "order_payments_select" on public.order_payments
  for select using (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or exists (
      select 1 from public.orders o
      where o.id = order_payments.order_id and o.customer_id = auth.uid()
    )
  );

create policy "payment_tx_select" on public.payment_transactions
  for select using (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or exists (
      select 1 from public.orders o
      where o.id = payment_transactions.order_id and o.customer_id = auth.uid()
    )
  );

create policy "payment_refunds_select" on public.payment_refunds
  for select using (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or exists (
      select 1 from public.orders o
      where o.id = payment_refunds.order_id and o.customer_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- kitchen_orders
-- ----------------------------------------------------------------------------
create policy "kitchen_orders_select" on public.kitchen_orders
  for select using (
    public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[])
  );

-- ----------------------------------------------------------------------------
-- delivery_agents & delivery_assignments
-- ----------------------------------------------------------------------------
create policy "delivery_agents_select" on public.delivery_agents
  for select using (
    user_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or public.is_delivery_agent_for_current_customer(delivery_agents.id)
  );

create policy "delivery_agents_admin_manage" on public.delivery_agents
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "delivery_agents_update_own_status" on public.delivery_agents
  for update using (user_id = auth.uid() and public.has_role('delivery_agent'))
  with check (user_id = auth.uid() and public.has_role('delivery_agent'));

create policy "delivery_assignments_select" on public.delivery_assignments
  for select using (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or public.is_current_user_delivery_agent(delivery_assignments.agent_id)
    or public.is_current_customer_order(delivery_assignments.order_id)
  );

-- ----------------------------------------------------------------------------
-- reviews
-- ----------------------------------------------------------------------------
create policy "reviews_select" on public.reviews
  for select using (
    is_published = true
    or customer_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
  );

create policy "reviews_customer_insert_eligible" on public.reviews
  for insert with check (
    customer_id = auth.uid()
    and exists (
      select 1 from public.orders o
      where o.id = reviews.order_id
        and o.customer_id = auth.uid()
        and o.order_status in ('delivered', 'picked_up', 'completed')
    )
  );

create policy "reviews_admin_manage" on public.reviews
  for update using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

-- ----------------------------------------------------------------------------
-- notifications
-- ----------------------------------------------------------------------------
create policy "notifications_select" on public.notifications
  for select using (
    recipient_user_id = auth.uid()
    or (target_role is not null and target_role = any(public.current_user_roles()))
  );

create policy "notifications_update_read" on public.notifications
  for update using (
    recipient_user_id = auth.uid()
    or (target_role is not null and target_role = any(public.current_user_roles()))
  );

create policy "notifications_delete_own" on public.notifications
  for delete using (
    recipient_user_id = auth.uid()
    or (
      target_role is not null
      and target_role = any(public.current_user_roles())
      and public.has_any_role(array['super_admin', 'admin']::public.app_role[])
    )
  );

-- ----------------------------------------------------------------------------
-- inventory & analytics summary tables
-- ----------------------------------------------------------------------------
create policy "inventory_items_select" on public.inventory_items
  for select using (public.has_any_role(array['super_admin', 'admin', 'kitchen_staff']::public.app_role[]));

create policy "inventory_items_admin_manage" on public.inventory_items
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "food_ingredients_select" on public.food_ingredients
  for select using (public.has_any_role(array['super_admin', 'admin', 'kitchen_staff']::public.app_role[]));

create policy "food_ingredients_admin_manage" on public.food_ingredients
  for all using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "inventory_movements_select" on public.inventory_movements
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "daily_summary_admin_select" on public.daily_sales_summary
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "monthly_summary_admin_select" on public.monthly_sales_summary
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy "yearly_summary_admin_select" on public.yearly_sales_summary
  for select using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

-- ----------------------------------------------------------------------------
-- Storage Buckets & Policies
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('branding', 'branding', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('menu-images', 'menu-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('invoices', 'invoices', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- Public read on public media buckets
create policy "storage_public_media_read" on storage.objects
  for select using (bucket_id in ('branding', 'menu-images', 'avatars'));

-- Admin upload/manage branding & menu images
create policy "storage_admin_media_write" on storage.objects
  for all using (
    bucket_id in ('branding', 'menu-images')
    and public.has_any_role(array['super_admin', 'admin']::public.app_role[])
  )
  with check (
    bucket_id in ('branding', 'menu-images')
    and public.has_any_role(array['super_admin', 'admin']::public.app_role[])
  );

-- Authenticated user avatar upload in their own folder (<user_id>/*)
create policy "storage_user_avatar_write" on storage.objects
  for all using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
    )
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
    )
  );

-- ----------------------------------------------------------------------------
-- Realtime Publication
-- ----------------------------------------------------------------------------
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'orders',
    'order_status_history',
    'kitchen_orders',
    'delivery_assignments',
    'delivery_agents',
    'food_items',
    'restaurant_settings',
    'notifications',
    'inventory_items',
    'restaurant_tables'
  ]
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $$;
