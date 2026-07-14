-- ============================================================================
-- Family HQ v5 — fix: new members appear without a reload
-- profiles was never in the Realtime publication, so a member who joined after
-- someone had the app open didn't show up for them (e.g. a kid couldn't be
-- assigned a job because they weren't in the list yet). Add it. RLS still
-- scopes delivery to the member's own household.
-- ADDITIVE and idempotent.
-- ============================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
