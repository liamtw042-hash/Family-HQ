-- ============================================================================
-- Family HQ v3 — Pass 1: live sync
-- Adds the tables the UI renders to the Realtime publication so inserts,
-- updates and deletes stream to every open client.
-- ADDITIVE and idempotent. Paste into the Supabase SQL editor and run.
-- ============================================================================

do $$
declare
  t text;
  wanted text[] := array[
    'jobs',
    'job_logs',
    'shopping_items',
    'dinner_slots',
    'coin_ledger',
    'privilege_requests'
  ];
begin
  foreach t in array wanted loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Realtime still enforces RLS: a client only receives a changed row if its own
-- policies would let it SELECT that row. Kids won't see other kids' coin rows.
