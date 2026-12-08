-- ============================================================================
-- Family HQ v6 — Home Hub
--
--   1. Coins are gone: ledger, privileges, Payday and coin-carrying swaps.
--   2. Jobs can take turns (a rotation between people), so "whose turn is the
--      dishes?" is answered by the app instead of argued about.
--   3. Parents can hand today's turn of any job to someone else.
--   4. A "kitchen" member type for the wall iPad: it can tick things off but
--      can't change settings, and it never shows up as a person.
--   5. Dog tracker (fed AM / fed PM / walked), shared calendars, bins, solar
--      and weather settings on the household.
--
-- Paste the whole file into the Supabase SQL editor and run it once.
-- Safe to re-run.
-- ============================================================================


-- ============================================================================
-- 1. Remove coins
-- ============================================================================

drop function if exists decide_request(uuid, boolean, text);
drop function if exists pay_member(uuid, uuid[], int[]);
drop function if exists week_coins(date, date);
drop function if exists offer_swap(uuid, date, uuid, int);
drop function if exists coin_balance(uuid);

drop table if exists privilege_requests;
drop table if exists privileges;
drop table if exists coin_ledger;

alter table jobs      drop column if exists coin_value;
alter table job_logs  drop column if exists paid_at;
alter table job_logs  drop column if exists coins_awarded;
alter table job_swaps drop column if exists coins;


-- ============================================================================
-- 2. Taking turns
--
-- A job with people in `rotation` has no fixed owner: its owner on any day is
-- worked out from the list. `rotation_every`:
--   'due'  — the turn moves on every time the job is due (dishes every night)
--   'week' — the turn moves on each Monday (cleaning for the week)
-- ============================================================================

alter table jobs add column if not exists rotation       uuid[] not null default '{}';
alter table jobs add column if not exists rotation_every text   not null default 'due';
alter table jobs add column if not exists rotation_start date;

alter table jobs drop constraint if exists jobs_rotation_every_check;
alter table jobs add constraint jobs_rotation_every_check
  check (rotation_every in ('due', 'week'));

-- Same rule as isDueToday() in lib/dates.ts.
create or replace function job_is_due(p_frequency text, p_days int[], p_date date)
returns boolean
language sql
immutable
as $$
  select case p_frequency
    when 'daily'    then true
    when 'weekdays' then extract(dow from p_date)::int between 1 and 5
    when 'weekends' then extract(dow from p_date)::int in (0, 6)
    when 'custom'   then extract(dow from p_date)::int = any (coalesce(p_days, '{}'))
    else false
  end;
$$;

-- Monday of the week containing p_date.
create or replace function week_monday(p_date date)
returns date
language sql
immutable
as $$
  select p_date - (extract(isodow from p_date)::int - 1);
$$;

-- Whose turn a rotating job is on a date. Null when the job doesn't rotate.
-- Mirrored exactly by rotationOwnerId() in lib/rotation.ts.
create or replace function rotation_owner(p_job_id uuid, p_date date)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  j     jobs%rowtype;
  n     int;
  start date;
  steps int;
begin
  select * into j from jobs where id = p_job_id;
  if not found then
    return null;
  end if;

  n := coalesce(array_length(j.rotation, 1), 0);
  if n = 0 then
    return null;
  end if;

  start := coalesce(j.rotation_start, (j.created_at at time zone 'UTC')::date);

  if j.rotation_every = 'week' then
    steps := (week_monday(p_date) - week_monday(start)) / 7;
  elsif p_date >= start then
    -- Times the job was due from the start up to (not including) this date.
    select count(*) into steps
      from generate_series(start, p_date - 1, interval '1 day') g(d)
     where job_is_due(j.frequency, j.days, g.d::date);
  else
    select -count(*) into steps
      from generate_series(p_date, start - 1, interval '1 day') g(d)
     where job_is_due(j.frequency, j.days, g.d::date);
  end if;

  -- Positive modulo, then 1-based array index.
  return j.rotation[(((steps % n) + n) % n) + 1];
end;
$$;

-- Whose job is this today: an accepted swap, else a pool claim, else whoever's
-- turn it is, else the standing owner.
create or replace function effective_owner(p_job_id uuid, p_due_date date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.to_member from job_swaps s
      where s.job_id = p_job_id and s.due_date = p_due_date and s.status = 'accepted'
      limit 1),
    (select c.member_id from job_claims c
      where c.job_id = p_job_id and c.due_date = p_due_date
      limit 1),
    rotation_owner(p_job_id, p_due_date),
    (select j.owner_id from jobs j where j.id = p_job_id)
  );
$$;


-- ============================================================================
-- 3. Swaps without coins
-- ============================================================================

-- Offer the job that is yours today to one of the other kids.
create or replace function offer_swap(
  p_job_id    uuid,
  p_due_date  date,
  p_to_member uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  j      jobs%rowtype;
  hh     uuid;
  lg     job_logs%rowtype;
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  hh := my_household();

  select * into j from jobs where id = p_job_id;
  if not found or j.household_id <> hh then
    raise exception 'That job is not in your household.';
  end if;
  if not j.active then
    raise exception 'That job is not running any more.';
  end if;

  if exists (
    select 1 from job_swaps
     where job_id = p_job_id and due_date = p_due_date and status = 'accepted'
  ) then
    raise exception 'That job has already been swapped today.';
  end if;

  -- Only whoever has the job that day (owner, or whose turn it is) can pass it on.
  if effective_owner(p_job_id, p_due_date) is distinct from auth.uid() then
    raise exception 'You can only offer your own jobs.';
  end if;

  if p_due_date < household_today(hh) then
    raise exception 'That day has passed.';
  end if;

  select * into lg from job_logs where job_id = p_job_id and due_date = p_due_date;
  if found and lg.status = 'done' then
    raise exception 'You have already ticked that job off.';
  end if;

  if p_to_member = auth.uid() then
    raise exception 'Pick someone else.';
  end if;
  if not exists (
    select 1 from profiles
     where id = p_to_member and household_id = hh and role = 'child'
  ) then
    raise exception 'You can only offer a job to one of the kids.';
  end if;

  insert into job_swaps (household_id, job_id, due_date, from_member, to_member)
    values (hh, p_job_id, p_due_date, auth.uid(), p_to_member)
  on conflict (job_id, due_date, to_member) where status = 'offered'
    do update set created_at = now()
  returning id into new_id;

  return new_id;
end;
$$;

-- Accept or decline an offer made to you.
create or replace function decide_swap(p_swap_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s  job_swaps%rowtype;
  j  jobs%rowtype;
  lg job_logs%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  select * into s from job_swaps where id = p_swap_id for update;
  if not found then
    raise exception 'Offer not found.';
  end if;
  if s.household_id <> my_household() then
    raise exception 'That offer is not in your household.';
  end if;
  if s.to_member <> auth.uid() then
    raise exception 'That offer was not made to you.';
  end if;
  if s.status <> 'offered' then
    raise exception 'That offer has already been decided.';
  end if;
  if s.due_date < household_today(s.household_id) then
    raise exception 'That offer has expired.';
  end if;

  if not p_accept then
    update job_swaps set status = 'declined', decided_at = now() where id = s.id;
    return;
  end if;

  select * into j from jobs where id = s.job_id;
  if not found or not j.active then
    raise exception 'That job is no longer running.';
  end if;

  select * into lg from job_logs where job_id = s.job_id and due_date = s.due_date;
  if found and lg.status = 'done' then
    raise exception 'That job has already been done.';
  end if;

  if exists (
    select 1 from job_swaps
     where job_id = s.job_id and due_date = s.due_date and status = 'accepted'
  ) then
    raise exception 'That job has already been swapped today.';
  end if;

  update job_swaps set status = 'accepted', decided_at = now() where id = s.id;

  update job_swaps set status = 'expired', decided_at = now()
    where job_id = s.job_id and due_date = s.due_date
      and status = 'offered' and id <> s.id;
end;
$$;

-- A parent hands one day's turn of a job to someone else. Recorded as an
-- accepted swap, so every screen already knows how to show it. Handing it back
-- to whoever it belonged to removes the swap.
create or replace function set_turn(p_job_id uuid, p_due_date date, p_member uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j        jobs%rowtype;
  hh       uuid;
  original uuid;
begin
  if not is_parent() then
    raise exception 'Only a parent can change whose turn it is.';
  end if;

  hh := my_household();

  select * into j from jobs where id = p_job_id;
  if not found or j.household_id <> hh then
    raise exception 'That job is not in your household.';
  end if;

  if not exists (
    select 1 from profiles
     where id = p_member and household_id = hh and role in ('parent', 'child')
  ) then
    raise exception 'Pick someone in the family.';
  end if;

  -- Who it belongs to with no swap in play.
  original := coalesce(
    (select c.member_id from job_claims c
      where c.job_id = p_job_id and c.due_date = p_due_date limit 1),
    rotation_owner(p_job_id, p_due_date),
    j.owner_id
  );
  if original is null then
    raise exception 'Nobody has that job today. It is in the pool.';
  end if;

  delete from job_swaps
   where job_id = p_job_id and due_date = p_due_date and status = 'accepted';

  update job_swaps set status = 'expired', decided_at = now()
   where job_id = p_job_id and due_date = p_due_date and status = 'offered';

  if p_member <> original then
    insert into job_swaps
      (household_id, job_id, due_date, from_member, to_member, status, decided_at)
    values
      (hh, p_job_id, p_due_date, original, p_member, 'accepted', now());
  end if;
end;
$$;

-- A rotating job always has someone on it, so it can't go in the pool.
create or replace function claim_job(p_job_id uuid, p_due_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j  jobs%rowtype;
  hh uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  hh := my_household();

  select * into j from jobs where id = p_job_id;
  if not found or j.household_id <> hh then
    raise exception 'That job is not in your household.';
  end if;
  if not j.active then
    raise exception 'That job is not running any more.';
  end if;
  if j.owner_id is not null or coalesce(array_length(j.rotation, 1), 0) > 0 then
    raise exception 'That job already has an owner.';
  end if;
  if exists (select 1 from profiles where id = auth.uid() and role = 'kitchen') then
    raise exception 'Claim it from your own phone.';
  end if;
  if p_due_date < household_today(hh) then
    raise exception 'That day has passed.';
  end if;
  if exists (
    select 1 from job_logs
     where job_id = p_job_id and due_date = p_due_date and status = 'done'
  ) then
    raise exception 'That job is already done.';
  end if;

  insert into job_claims (household_id, job_id, due_date, member_id)
    values (hh, p_job_id, p_due_date, auth.uid());
exception
  when unique_violation then
    raise exception 'Someone has already claimed that.';
end;
$$;


-- ============================================================================
-- 4. The kitchen screen
-- ============================================================================

alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check
  check (role in ('parent', 'child', 'kitchen'));

create or replace function join_household(code text, member_name text, member_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  hh      households%rowtype;
  colors  text[] := array[
            '#0D9488', '#F59E0B', '#8B5CF6', '#EC4899',
            '#10B981', '#3B82F6', '#EF4444', '#6366F1'];
  picked  text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'You already belong to a family.';
  end if;

  if coalesce(trim(member_name), '') = '' then
    raise exception 'Tell us your name.';
  end if;

  if member_role not in ('parent', 'child', 'kitchen') then
    raise exception 'Pick parent, kid or kitchen screen.';
  end if;

  select * into hh from households where join_code = upper(trim(code));
  if not found then
    raise exception 'No family found with that code.';
  end if;

  picked := case
    when member_role = 'kitchen' then '#64748B'
    else colors[1 + floor(random() * array_length(colors, 1))::int]
  end;

  insert into profiles (id, household_id, name, role, color)
    values (auth.uid(), hh.id, trim(member_name), member_role, picked);

  return hh.name;
end;
$$;


-- ============================================================================
-- 5. Household settings: dog, bins, solar, weather
-- ============================================================================

alter table households add column if not exists pet_name          text not null default 'the dog';
alter table households add column if not exists bin_day           int  check (bin_day between 0 and 6);
alter table households add column if not exists bin_weekly        text not null default 'Red';
alter table households add column if not exists bin_alt_a         text not null default 'Yellow';
alter table households add column if not exists bin_alt_b         text not null default 'Green';
-- Any collection day on which bin_alt_a went out. Sets which fortnight is which.
alter table households add column if not exists bin_alt_anchor    date;
alter table households add column if not exists solar_threshold_w int  not null default 1500;
alter table households add column if not exists location_name     text not null default 'Newcastle';
alter table households add column if not exists location_lat      double precision not null default -32.9283;
alter table households add column if not exists location_lon      double precision not null default 151.7817;

drop policy if exists households_update on households;
create policy households_update on households
  for update using (id = my_household() and is_parent())
  with check (id = my_household() and is_parent());

grant update on households to authenticated;


-- ============================================================================
-- 6. Dog tracker
-- ============================================================================

create table if not exists pet_logs (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  log_date     date not null,
  kind         text not null check (kind in ('fed_am', 'fed_pm', 'walked')),
  done_by      uuid references profiles (id) on delete set null,
  done_at      timestamptz not null default now(),
  unique (household_id, log_date, kind)
);
create index if not exists pet_logs_household_date_idx on pet_logs (household_id, log_date);

-- Tap to record, tap again within 2 minutes to undo a mis-tap. A parent can
-- undo any time. p_member says who did it (the kitchen screen asks), and
-- defaults to whoever is signed in.
create or replace function toggle_pet(p_kind text, p_member uuid default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  hh       uuid;
  today    date;
  who      uuid;
  existing pet_logs%rowtype;
  nm       text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_kind not in ('fed_am', 'fed_pm', 'walked') then
    raise exception 'Unknown dog job.';
  end if;

  hh := my_household();
  today := household_today(hh);

  select * into existing
    from pet_logs where household_id = hh and log_date = today and kind = p_kind;

  if found then
    if is_parent() or existing.done_at > now() - interval '2 minutes' then
      delete from pet_logs where id = existing.id;
      return 'undone';
    end if;
    select name into nm from profiles where id = existing.done_by;
    raise exception 'Already done by %.', coalesce(nm, 'someone');
  end if;

  who := coalesce(p_member, auth.uid());
  if not exists (
    select 1 from profiles
     where id = who and household_id = hh and role in ('parent', 'child')
  ) then
    raise exception 'Pick who did it.';
  end if;

  insert into pet_logs (household_id, log_date, kind, done_by)
    values (hh, today, p_kind, who);
  return 'done';
end;
$$;

alter table pet_logs enable row level security;

drop policy if exists pet_logs_select on pet_logs;
create policy pet_logs_select on pet_logs
  for select using (household_id = my_household());

grant select on pet_logs to authenticated;
revoke insert, update, delete on pet_logs from authenticated;


-- ============================================================================
-- 7. Shared calendars (read-only iCloud / Google links)
-- ============================================================================

create table if not exists household_calendars (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name         text not null,
  color        text not null default '#0D9488',
  url          text not null,
  created_at   timestamptz not null default now()
);
create index if not exists household_calendars_household_idx on household_calendars (household_id);

alter table household_calendars enable row level security;

drop policy if exists household_calendars_select on household_calendars;
create policy household_calendars_select on household_calendars
  for select using (household_id = my_household());

drop policy if exists household_calendars_insert on household_calendars;
create policy household_calendars_insert on household_calendars
  for insert with check (is_parent() and household_id = my_household());

drop policy if exists household_calendars_update on household_calendars;
create policy household_calendars_update on household_calendars
  for update using (is_parent() and household_id = my_household())
  with check (is_parent() and household_id = my_household());

drop policy if exists household_calendars_delete on household_calendars;
create policy household_calendars_delete on household_calendars
  for delete using (is_parent() and household_id = my_household());

grant select, insert, update, delete on household_calendars to authenticated;


-- ============================================================================
-- 8. Grants and Realtime
-- ============================================================================

grant execute on function job_is_due(text, int[], date)      to authenticated;
grant execute on function week_monday(date)                  to authenticated;
grant execute on function rotation_owner(uuid, date)         to authenticated;
grant execute on function effective_owner(uuid, date)        to authenticated;
grant execute on function offer_swap(uuid, date, uuid)       to authenticated;
grant execute on function decide_swap(uuid, boolean)         to authenticated;
grant execute on function set_turn(uuid, date, uuid)         to authenticated;
grant execute on function claim_job(uuid, date)              to authenticated;
grant execute on function join_household(text, text, text)   to authenticated;
grant execute on function toggle_pet(text, uuid)             to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['pet_logs', 'households'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
