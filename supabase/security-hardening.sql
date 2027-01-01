-- fitAI security hardening: least-privilege grants and safe auth trigger.
-- RLS policies already enforce ownership; this removes table-wide privileges that bypass RLS.

revoke all on table public.profiles, public.favorites, public.view_history, public.reviews from anon, public;
revoke truncate, references, trigger on table public.profiles, public.favorites, public.view_history, public.reviews from authenticated;
grant select, insert, update, delete on table public.profiles, public.favorites, public.view_history, public.reviews to authenticated;

-- Trigger-only function: use an empty search_path and fully-qualified objects.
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

revoke all on function public.handle_new_user() from public, anon, authenticated;
