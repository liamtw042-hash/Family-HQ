-- ============================================================================
-- Family HQ v5 — Pass 3: weekly reset
-- The weekly summary is computed on the client from tables everyone can already
-- read — except coins, where a kid can only see their own ledger. This exposes
-- just the per-person TOTALS for the household (earned, spent, balance), not the
-- individual rows, so the week's coin picture can be shown to everyone.
-- ADDITIVE and idempotent.
-- ============================================================================

-- So the Sunday-evening summary push fires once, not every 5-minute slot.
alter table households add column if not exists summary_pushed_on date;

-- Per-member coin totals for the household. `earned`/`spent` are windowed to
-- the week (in the household's own timezone); `balance` is all-time.
create or replace function week_coins(p_start date, p_end date)
returns table (member_id uuid, earned int, spent int, balance int)
language sql
stable
security definer
set search_path = public
as $$
  with tz as (
    select coalesce((select timezone from households where id = my_household()), 'UTC') as zone
  )
  select
    p.id,
    coalesce(sum(case
      when (l.created_at at time zone (select zone from tz))::date between p_start and p_end
       and l.delta > 0 then l.delta else 0 end), 0)::int,
    coalesce(sum(case
      when (l.created_at at time zone (select zone from tz))::date between p_start and p_end
       and l.delta < 0 then -l.delta else 0 end), 0)::int,
    coalesce(sum(l.delta), 0)::int
  from profiles p
  left join coin_ledger l on l.member_id = p.id
  where p.household_id = my_household()
  group by p.id;
$$;

grant execute on function week_coins(date, date) to authenticated;
