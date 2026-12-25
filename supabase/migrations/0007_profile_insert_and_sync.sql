-- ============================================================================
-- 0007_profile_insert_and_sync.sql
-- Allow authenticated users to insert/upsert their own profile row if missing
-- and backfill any pre-existing auth.users rows into public.profiles/user_roles.
-- ============================================================================

do $$ begin
  create policy "profiles_insert_own" on public.profiles
    for insert with check (id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "user_roles_select" on public.user_roles
    for select using (
      user_id = auth.uid()
      or public.has_any_role(array['super_admin', 'admin']::public.app_role[])
    );
exception when duplicate_object then null; end $$;

grant execute on function public.current_user_roles() to authenticated;

-- Backfill any existing auth.users into public.profiles and sync missing mobile/name
insert into public.profiles (id, full_name, mobile, email)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(u.email, 'user'), '@', 1)),
  nullif(u.raw_user_meta_data ->> 'mobile', ''),
  coalesce(u.email, '')
from auth.users u
on conflict (id) do update
set
  full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name),
  mobile = coalesce(nullif(public.profiles.mobile, ''), excluded.mobile);

insert into public.user_roles (user_id, role)
select u.id, 'customer'::public.app_role
from auth.users u
on conflict (user_id, role) do nothing;
