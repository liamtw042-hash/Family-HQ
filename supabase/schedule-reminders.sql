-- ============================================================================
-- Family HQ — schedule the reminder Edge Function every 5 minutes.
-- Run this ONCE, AFTER you've deployed the send-reminders function.
--
-- Replace <PROJECT_REF> with your project ref (Settings -> General), and
-- <ANON_KEY> with your anon key. If you set a CRON_SECRET on the function,
-- change the Authorization header to 'Bearer <CRON_SECRET>' to match.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove any previous schedule with this name, then (re)create it.
select cron.unschedule('family-hq-reminders')
where exists (select 1 from cron.job where jobname = 'family-hq-reminders');

select cron.schedule(
  'family-hq-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := 'https://<PROJECT_REF>.functions.supabase.co/send-reminders',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer <ANON_KEY>"}'::jsonb,
    body    := '{}'::jsonb
  );
  $$
);
