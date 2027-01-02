-- RET cross-device memory and server-side daily AI usage quota.
-- Additive only: existing profiles, favorites, reviews and view_history are untouched.

create table if not exists public.ret_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb
    check (
      jsonb_typeof(messages) = 'array'
      and jsonb_array_length(messages) <= 40
      and octet_length(messages::text) <= 196608
    ),
  preferences jsonb not null default '{}'::jsonb
    check (
      jsonb_typeof(preferences) = 'object'
      and octet_length(preferences::text) <= 8192
    ),
  updated_at timestamptz not null default now()
);

alter table public.ret_memory enable row level security;

revoke all on table public.ret_memory from public, anon;
grant select, insert, update on table public.ret_memory to authenticated;

drop policy if exists ret_memory_select_own on public.ret_memory;
create policy ret_memory_select_own
  on public.ret_memory
  for select
  to authenticated
  using (user_id = (select auth.uid()) and public.is_real_user());

drop policy if exists ret_memory_insert_own on public.ret_memory;
create policy ret_memory_insert_own
  on public.ret_memory
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and public.is_real_user());

drop policy if exists ret_memory_update_own on public.ret_memory;
create policy ret_memory_update_own
  on public.ret_memory
  for update
  to authenticated
  using (user_id = (select auth.uid()) and public.is_real_user())
  with check (user_id = (select auth.uid()) and public.is_real_user());

-- This table is accessible only through the narrowly scoped quota function below.
create table if not exists public.ret_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  quota_day date not null,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, quota_day)
);

alter table public.ret_ai_usage enable row level security;
revoke all on table public.ret_ai_usage from public, anon, authenticated;

-- Atomically enforce a per-account daily request cap without exposing the usage table.
create or replace function public.consume_ret_ai_quota(p_daily_limit integer default 40)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_count integer;
  v_limit integer := greatest(1, least(coalesce(p_daily_limit, 40), 100));
begin
  if v_user_id is null or not public.is_real_user() then
    return false;
  end if;

  insert into public.ret_ai_usage as current_usage (user_id, quota_day, request_count)
  values (v_user_id, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, quota_day)
  do update set
    request_count = current_usage.request_count + 1,
    updated_at = now()
  returning request_count into v_request_count;

  return v_request_count <= v_limit;
end;
$$;

revoke all on function public.consume_ret_ai_quota(integer) from public, anon, authenticated;
grant execute on function public.consume_ret_ai_quota(integer) to authenticated;
