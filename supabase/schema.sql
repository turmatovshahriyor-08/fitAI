-- Shared reviews for fitAI. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Anonymous sign-ins are not required. Keep them disabled in Authentication settings.

create table if not exists public.reviews (
  id         uuid primary key default gen_random_uuid(),
  tool       text not null check (char_length(tool) between 1 and 60),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rating     smallint not null check (rating between 1 and 5),
  name       text not null default '' check (char_length(name) <= 40),
  text       text not null default '' check (char_length(text) <= 500),
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tool, user_id)
);

alter table public.reviews enable row level security;

drop policy if exists "read visible reviews" on public.reviews;
create policy "read visible reviews" on public.reviews
  for select to authenticated
  using (
    coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and (hidden = false or user_id = (select auth.uid()))
  );

drop policy if exists "insert own review" on public.reviews;
create policy "insert own review" on public.reviews
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and hidden = false
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "update own review" on public.reviews;
create policy "update own review" on public.reviews
  for update to authenticated
  using (user_id = (select auth.uid()) and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false)
  with check (
    user_id = (select auth.uid())
    and hidden = false
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "delete own review" on public.reviews;
create policy "delete own review" on public.reviews
  for delete to authenticated
  using (user_id = (select auth.uid()) and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);

-- No anonymous API access. RLS remains the row-level authority.
revoke all on public.reviews from anon, public;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.reviews to authenticated;
