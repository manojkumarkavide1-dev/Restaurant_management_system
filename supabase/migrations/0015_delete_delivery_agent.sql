-- ============================================================================
-- 0015_delete_delivery_agent.sql
-- Allow deleting delivery agents safely while preserving historical order records:
-- 1. Relax delivery_assignments.agent_id FK to ON DELETE SET NULL.
-- 2. Add delete_delivery_agent RPC (Admin/Super Admin only, blocks deletion if
--    agent has active deliveries, revokes delivery_agent role, audits, deletes).
-- ============================================================================

alter table public.delivery_assignments alter column agent_id drop not null;

alter table public.delivery_assignments
  drop constraint if exists delivery_assignments_agent_id_fkey;

alter table public.delivery_assignments
  add constraint delivery_assignments_agent_id_fkey
  foreign key (agent_id)
  references public.delivery_agents(id)
  on delete set null;

create or replace function public.delete_delivery_agent(
  p_agent_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agent public.delivery_agents%rowtype;
  v_active_count integer := 0;
begin
  if not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'Unauthorized: only Admin or Super Admin can delete delivery agents';
  end if;

  select * into v_agent
  from public.delivery_agents
  where id = p_agent_id
  for update;

  if not found then
    raise exception 'Delivery agent not found';
  end if;

  select count(*) into v_active_count
  from public.delivery_assignments da
  join public.orders o on o.id = da.order_id
  where da.agent_id = p_agent_id
    and da.status not in ('delivered', 'cancelled')
    and o.order_status not in ('delivered', 'completed', 'picked_up', 'cancelled');

  if v_active_count > 0 then
    raise exception 'Cannot delete % because they have % active delivery order(s). Reassign or complete those orders first.', v_agent.full_name, v_active_count;
  end if;

  if v_agent.user_id is not null then
    delete from public.user_roles
    where user_id = v_agent.user_id
      and role = 'delivery_agent';
  end if;

  perform public.write_audit_log(
    'delivery_agent_deleted',
    'delivery_agents',
    v_agent.id::text,
    jsonb_build_object(
      'full_name', v_agent.full_name,
      'email', v_agent.email,
      'mobile', v_agent.mobile,
      'user_id', v_agent.user_id
    ),
    null
  );

  delete from public.delivery_agents where id = p_agent_id;

  return jsonb_build_object('deleted', true, 'full_name', v_agent.full_name);
end;
$$;

grant execute on function public.delete_delivery_agent(uuid) to authenticated;
