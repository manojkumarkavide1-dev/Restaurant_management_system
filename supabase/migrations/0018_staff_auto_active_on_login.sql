-- ============================================================================
-- 0018_staff_auto_active_on_login.sql
-- Automatically mark a staff member Active when they sign in with their
-- verified staff/domain email, while preserving manual Super Admin Active/
-- Inactive toggles between logins.
-- ============================================================================

create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('app.staff_login_activation_uid', true), '') = new.id::text then
    new.loyalty_points = old.loyalty_points;
    return new;
  end if;

  if auth.uid() is not null and not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    new.is_active = old.is_active;
    new.loyalty_points = old.loyalty_points;
  end if;
  return new;
end;
$$;

create or replace function public.mark_staff_active_on_login()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_auth_email text := '';
  v_prof_email text := '';
  v_is_staff boolean := false;
  v_rows integer := 0;
  v_changed boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'activated', false, 'is_staff', false);
  end if;

  select lower(trim(coalesce(email, '')))
  into v_auth_email
  from auth.users
  where id = v_uid;

  select lower(trim(coalesce(p.email, '')))
  into v_prof_email
  from public.profiles p
  where p.id = v_uid;

  select (
    exists (
      select 1
      from public.user_roles ur
      where ur.user_id = v_uid
        and ur.role in ('super_admin', 'admin', 'cashier', 'kitchen_staff', 'delivery_agent')
    )
    or exists (
      select 1
      from public.staff s
      where s.user_id = v_uid
    )
    or exists (
      select 1
      from public.delivery_agents da
      where da.user_id = v_uid
    )
  ) into v_is_staff;

  if not v_is_staff then
    return jsonb_build_object('ok', true, 'activated', false, 'is_staff', false);
  end if;

  if v_prof_email <> '' and v_auth_email <> '' and v_prof_email <> v_auth_email then
    return jsonb_build_object('ok', true, 'activated', false, 'is_staff', true);
  end if;

  perform set_config('app.staff_login_activation_uid', v_uid::text, true);

  update public.profiles
  set is_active = true
  where id = v_uid
    and is_active = false;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    v_changed := true;
  end if;

  update public.staff
  set is_active = true
  where user_id = v_uid
    and is_active = false;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    v_changed := true;
  end if;

  update public.delivery_agents
  set is_active = true
  where user_id = v_uid
    and is_active = false;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    v_changed := true;
  end if;

  if v_changed then
    perform public.write_audit_log(
      'staff_auto_activated_on_login',
      'staff',
      v_uid::text,
      null,
      jsonb_build_object('email', v_auth_email, 'trigger', 'login')
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'activated', v_changed,
    'is_staff', true
  );
end;
$$;

grant execute on function public.mark_staff_active_on_login() to authenticated;
