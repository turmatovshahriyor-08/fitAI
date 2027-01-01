-- fitAI backend: profiles, synced favorites, view history, account deletion.
-- Run after schema.sql (safe to re-run).
create or replace function public.is_real_user()
returns boolean
language sql
stable
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  created_at   timestamptz not null default now()
);
create table if not exists public.favorites (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tool       text not null check (char_length(tool) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (user_id, tool)
);
create table if not exists public.view_history (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tool      text not null check (char_length(tool) between 1 and 60),
  viewed_at timestamptz not null default now(),
  primary key (user_id, tool)
);

-- A profile is created for every new account.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
revoke all on function public.handle_new_user() from public, anon, authenticated;

insert into public.profiles (id, display_name)
  select id, left(coalesce(raw_user_meta_data ->> 'full_name', ''), 60)
  from auth.users on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.favorites enable row level security;
alter table public.view_history enable row level security;

drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for all to authenticated
  using (id = (select auth.uid()) and public.is_real_user())
  with check (id = (select auth.uid()) and public.is_real_user());
drop policy if exists own_favorites on public.favorites;
create policy own_favorites on public.favorites for all to authenticated
  using (user_id = (select auth.uid()) and public.is_real_user())
  with check (user_id = (select auth.uid()) and public.is_real_user());
drop policy if exists own_history on public.view_history;
create policy own_history on public.view_history for all to authenticated
  using (user_id = (select auth.uid()) and public.is_real_user())
  with check (user_id = (select auth.uid()) and public.is_real_user());

revoke all on public.profiles, public.favorites, public.view_history from anon, public;
grant select, insert, update, delete on public.profiles, public.favorites, public.view_history to authenticated;
revoke all on function public.is_real_user() from public, anon;
grant execute on function public.is_real_user() to authenticated;

-- Only a real signed-in user may delete their own account.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_real_user() then raise exception 'A signed-in account is required'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
