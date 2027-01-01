-- fitAI production hardening migration.
-- Run AFTER backend.sql and schema.sql in the Supabase SQL Editor.
-- This migration makes all personal data and reviews available only to authenticated,
-- non-anonymous users. It is safe to re-run.

create or replace function public.is_real_user()
returns boolean
language sql
stable
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

-- Keep private user data isolated by the authenticated user's UUID.
alter table public.profiles enable row level security;
alter table public.favorites enable row level security;
alter table public.view_history enable row level security;
alter table public.reviews enable row level security;

drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles
  for all to authenticated
  using (id = (select auth.uid()) and public.is_real_user())
  with check (id = (select auth.uid()) and public.is_real_user());

drop policy if exists own_favorites on public.favorites;
create policy own_favorites on public.favorites
  for all to authenticated
  using (user_id = (select auth.uid()) and public.is_real_user())
  with check (user_id = (select auth.uid()) and public.is_real_user());

drop policy if exists own_history on public.view_history;
create policy own_history on public.view_history
  for all to authenticated
  using (user_id = (select auth.uid()) and public.is_real_user())
  with check (user_id = (select auth.uid()) and public.is_real_user());

-- Reviews are visible only to signed-in Google/OAuth users. A user may edit
-- or delete only their own review; hidden reviews remain invisible to everyone.
drop policy if exists "read visible reviews" on public.reviews;
drop policy if exists "insert own review" on public.reviews;
drop policy if exists "update own review" on public.reviews;
drop policy if exists "delete own review" on public.reviews;

create policy "read visible reviews" on public.reviews
  for select to authenticated
  using (
    public.is_real_user()
    and (hidden = false or user_id = (select auth.uid()))
  );

create policy "insert own review" on public.reviews
  for insert to authenticated
  with check (
    public.is_real_user()
    and user_id = (select auth.uid())
    and hidden = false
  );

create policy "update own review" on public.reviews
  for update to authenticated
  using (public.is_real_user() and user_id = (select auth.uid()))
  with check (
    public.is_real_user()
    and user_id = (select auth.uid())
    and hidden = false
  );

create policy "delete own review" on public.reviews
  for delete to authenticated
  using (public.is_real_user() and user_id = (select auth.uid()));

-- Explicit grants: RLS remains the authority for row-level access.
revoke all on public.profiles, public.favorites, public.view_history, public.reviews from anon, public;
revoke truncate, references, trigger on public.profiles, public.favorites, public.view_history, public.reviews from authenticated;
grant select, insert, update, delete on public.profiles, public.favorites, public.view_history, public.reviews to authenticated;
grant usage on schema public to authenticated;

-- Indexes for the account screen, review list and per-user history.
create index if not exists favorites_user_created_idx
  on public.favorites (user_id, created_at desc);
create index if not exists view_history_user_viewed_idx
  on public.view_history (user_id, viewed_at desc);
create index if not exists reviews_tool_created_idx
  on public.reviews (tool, created_at desc);
create index if not exists reviews_user_created_idx
  on public.reviews (user_id, created_at desc);
-- Supports the global, stable review feed order used by the paginated client query.
create index if not exists reviews_created_id_idx
  on public.reviews (created_at desc, id asc);

-- Account deletion is performed server-side; FK cascades remove owned records.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_real_user() then
    raise exception 'A signed-in account is required';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.is_real_user() from public, anon;
grant execute on function public.is_real_user() to authenticated;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
