-- Make the shared data usable only by people signed in with Google.
-- Guest (anonymous) sessions no longer count. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- The website itself shows only a sign-in screen to visitors who are not signed in; this file makes the
-- database refuse them too, even if someone calls it directly.

-- Reading reviews: signed-in Google users only
drop policy if exists "read visible reviews" on public.reviews;
create policy "read visible reviews" on public.reviews
  for select to authenticated
  using (
    coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and (hidden = false or user_id = auth.uid())
  );

-- Writing, changing and deleting your own review: signed-in Google users only
drop policy if exists "insert own review" on public.reviews;
create policy "insert own review" on public.reviews
  for insert to authenticated
  with check (
    user_id = auth.uid() and hidden = false
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "update own review" on public.reviews;
create policy "update own review" on public.reviews
  for update to authenticated
  using (user_id = auth.uid() and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false)
  with check (user_id = auth.uid() and hidden = false and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "delete own review" on public.reviews;
create policy "delete own review" on public.reviews
  for delete to authenticated
  using (user_id = auth.uid() and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);

-- Visitors who are not signed in at all get nothing
revoke select on public.reviews from anon;

-- After this you can switch OFF: Authentication -> Sign In / Providers -> "Allow anonymous sign-ins".

-- Optional clean-up of the earlier views/saves experiment (safe to skip if you never ran it):
-- drop function if exists public.trending_tools(integer);
-- drop table if exists public.tool_views, public.tool_saves;
