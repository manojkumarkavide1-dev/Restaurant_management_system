-- ============================================================================
-- 0009_fix_rls_recursion.sql
-- Break 3-way circular RLS recursion between orders, delivery_assignments,
-- and delivery_agents using SECURITY DEFINER lookup helpers.
-- ============================================================================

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

grant execute on function public.is_order_assigned_to_current_agent(uuid) to authenticated;
grant execute on function public.is_current_customer_order(uuid) to authenticated;
grant execute on function public.is_current_user_delivery_agent(uuid) to authenticated;
grant execute on function public.is_delivery_agent_for_current_customer(uuid) to authenticated;

drop policy if exists "orders_select" on public.orders;
create policy "orders_select" on public.orders
  for select using (
    customer_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier', 'kitchen_staff']::public.app_role[])
    or (
      public.has_role('delivery_agent')
      and public.is_order_assigned_to_current_agent(orders.id)
    )
  );

drop policy if exists "delivery_agents_select" on public.delivery_agents;
create policy "delivery_agents_select" on public.delivery_agents
  for select using (
    user_id = auth.uid()
    or public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or public.is_delivery_agent_for_current_customer(delivery_agents.id)
  );

drop policy if exists "delivery_assignments_select" on public.delivery_assignments;
create policy "delivery_assignments_select" on public.delivery_assignments
  for select using (
    public.has_any_role(array['super_admin', 'admin', 'cashier']::public.app_role[])
    or public.is_current_user_delivery_agent(delivery_assignments.agent_id)
    or public.is_current_customer_order(delivery_assignments.order_id)
  );
