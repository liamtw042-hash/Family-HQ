-- ============================================================================
-- Family HQ v3 — Pass 3: push notifications
-- Stores web-push subscriptions, the parent's daily wrap time, and each
-- household's timezone (so the reminder cron knows what "7pm" means).
-- ADDITIVE and idempotent. Paste into the Supabase SQL editor and run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Where to send a push. One row per device per member.
-- ----------------------------------------------------------------------------
create table if not exists push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  member_id    uuid not null references profiles (id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  created_at   timestamptz not null default now()
);
create index if not exists push_subscriptions_member_idx on push_subscriptions (member_id);
create index if not exists push_subscriptions_household_idx on push_subscriptions (household_id);

-- ----------------------------------------------------------------------------
-- 2. The one time a parent gets pinged: their daily wrap-up. Null = off.
-- ----------------------------------------------------------------------------
alter table profiles add column if not exists wrap_time time;

-- ----------------------------------------------------------------------------
-- 3. The household's wall-clock timezone. Reminder times are wall-clock, so the
--    cron needs this to decide when "7pm" is. Change it if you're not in NSW.
-- ----------------------------------------------------------------------------
alter table households add column if not exists timezone text not null default 'Australia/Sydney';

-- ----------------------------------------------------------------------------
-- 4. RLS — each person manages only their own subscriptions. The reminder
--    Edge Function reads everything with the service role, bypassing RLS.
-- ----------------------------------------------------------------------------
alter table push_subscriptions enable row level security;

drop policy if exists push_select on push_subscriptions;
create policy push_select on push_subscriptions
  for select using (member_id = auth.uid());

drop policy if exists push_insert on push_subscriptions;
create policy push_insert on push_subscriptions
  for insert with check (member_id = auth.uid() and household_id = my_household());

drop policy if exists push_update on push_subscriptions;
create policy push_update on push_subscriptions
  for update using (member_id = auth.uid())
  with check (member_id = auth.uid());

drop policy if exists push_delete on push_subscriptions;
create policy push_delete on push_subscriptions
  for delete using (member_id = auth.uid());

grant select, insert, update, delete on push_subscriptions to authenticated;
