-- ============================================================================
-- 0017_staff_status_rpc.sql
-- Secure RPC for Super Admins to toggle active/inactive status across
-- profiles, staff, and linked delivery_agents atomically with audit logging.
-- ============================================================================

create or replace function public.set_staff_member_active(
  p_user_id uuid default null,
  p_agent_id uuid default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_target_user_id uuid := p_user_id;
begin
  if v_actor_id is null or not public.has_role('super_admin') then
    raise exception 'Unauthorized: only Super Admin can change staff active status';
  end if;

  if v_target_user_id is null and p_agent_id is not null then
    select da.user_id into v_target_user_id
    from public.delivery_agents da
    where da.id = p_agent_id;
  end if;

  if v_target_user_id is null and p_agent_id is null then
    raise exception 'Staff member identifier is required';
  end if;

  if v_target_user_id is not null and v_target_user_id = v_actor_id and not p_is_active then
    raise exception 'You cannot deactivate your own active Super Admin account';
  end if;

  if v_target_user_id is not null then
    update public.profiles
    set is_active = p_is_active
    where id = v_target_user_id;

    update public.staff
    set is_active = p_is_active
    where user_id = v_target_user_id;

    update public.delivery_agents
    set
      is_active = p_is_active,
      is_available = case when p_is_active then is_available else false end
    where user_id = v_target_user_id;
  elsif p_agent_id is not null then
    update public.delivery_agents
    set
      is_active = p_is_active,
      is_available = case when p_is_active then is_available else false end
    where id = p_agent_id;
  end if;

  perform public.write_audit_log(
    case when p_is_active then 'staff_activated' else 'staff_deactivated' end,
    case when p_agent_id is not null and v_target_user_id is null then 'delivery_agents' else 'staff' end,
    coalesce(v_target_user_id, p_agent_id)::text,
    null,
    jsonb_build_object('is_active', p_is_active)
  );

  return jsonb_build_object(
    'ok', true,
    'is_active', p_is_active,
    'user_id', v_target_user_id,
    'agent_id', p_agent_id
  );
end;
$$;

grant execute on function public.set_staff_member_active(uuid, uuid, boolean) to authenticated;
