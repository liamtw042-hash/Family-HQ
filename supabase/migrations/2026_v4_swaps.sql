-- ============================================================================
-- Family HQ v4 — job swaps
-- A kid offers one of their jobs to a sibling with coins attached. The sibling
-- accepts or declines. On accept the coins move kid-to-kid immediately and, for
-- that day only, the job's effective owner becomes the accepter. jobs.owner_id
-- is never touched.
--
-- ADDITIVE and idempotent. Paste the whole file into the Supabase SQL editor
-- and run it once. Safe to re-run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The swap offer itself.
-- ----------------------------------------------------------------------------
create table if not exists job_swaps (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  job_id       uuid not null references jobs (id) on delete cascade,
  due_date     date not null,
  from_member  uuid not null references profiles (id) on delete cascade,
  to_member    uuid not null references profiles (id) on delete cascade,
  coins        int  not null default 0 check (coins >= 0),
  status       text not null default 'offered'
                 check (status in ('offered', 'accepted', 'declined', 'expired')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  check (from_member <> to_member)
);

create index if not exists job_swaps_household_date_idx on job_swaps (household_id, due_date);
create index if not exists job_swaps_job_date_idx       on job_swaps (job_id, due_date);
create index if not exists job_swaps_to_member_idx      on job_swaps (to_member, status);

-- A job can be handed over at most once per day: one accepted swap, and one
-- live offer per person. Both enforced in the database, not just in the UI.
create unique index if not exists job_swaps_one_accepted
  on job_swaps (job_id, due_date) where status = 'accepted';

create unique index if not exists job_swaps_one_open_offer
  on job_swaps (job_id, due_date, to_member) where status = 'offered';

-- ----------------------------------------------------------------------------
-- 2. Lookups. "Whose job is this today?" is a query, never a stored mutation.
-- ----------------------------------------------------------------------------

-- The household's own wall-clock date (v3 pass 3 gave every household a tz).
create or replace function household_today(p_household uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (now() at time zone coalesce(
            (select timezone from households where id = p_household),
            'UTC'))::date;
$$;

-- Who actually owns this job on this date: the accepter of an accepted swap,
-- otherwise the job's standing owner.
create or replace function effective_owner(p_job_id uuid, p_due_date date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.to_member
       from job_swaps s
      where s.job_id = p_job_id
        and s.due_date = p_due_date
        and s.status = 'accepted'
      limit 1),
    (select j.owner_id from jobs j where j.id = p_job_id)
  );
$$;

-- A member's coin balance. Internal only — kids must not be able to read each
-- other's balances, so execute is revoked from everyone below.
create or replace function coin_balance(p_member uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(delta), 0)::int from coin_ledger where member_id = p_member;
$$;

revoke execute on function coin_balance(uuid) from public;

-- ----------------------------------------------------------------------------
-- 3. Making, deciding and expiring offers. Every coin movement runs through a
--    security-definer function — a kid can never POST a coin_ledger row.
-- ----------------------------------------------------------------------------

-- Offer one of your jobs to someone else, with coins attached (0 is allowed).
create or replace function offer_swap(
  p_job_id    uuid,
  p_due_date  date,
  p_to_member uuid,
  p_coins     int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  j        jobs%rowtype;
  hh       uuid;
  amt      int := greatest(0, coalesce(p_coins, 0));
  lg       job_logs%rowtype;
  new_id   uuid;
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

  -- Only the job's owner can hand it on, and only if it hasn't already been
  -- handed on today. No chains: one swap per job per day.
  if j.owner_id is distinct from auth.uid() then
    raise exception 'You can only offer your own jobs.';
  end if;
  if exists (
    select 1 from job_swaps
     where job_id = p_job_id and due_date = p_due_date and status = 'accepted'
  ) then
    raise exception 'That job has already been swapped today.';
  end if;

  -- Not for a day that's already gone.
  if p_due_date < household_today(hh) then
    raise exception 'That day has passed.';
  end if;

  -- Can't give away work you've already done.
  select * into lg from job_logs where job_id = p_job_id and due_date = p_due_date;
  if found and lg.status = 'done' then
    raise exception 'You have already ticked that job off.';
  end if;

  -- You hand a job to a sibling, not to a parent: Payday only pays kids, so a
  -- job must never end the day owned by a parent.
  if p_to_member = auth.uid() then
    raise exception 'Pick someone else.';
  end if;
  if not exists (
    select 1 from profiles
     where id = p_to_member and household_id = hh and role = 'child'
  ) then
    raise exception 'You can only offer a job to one of the kids.';
  end if;

  -- You can't offer coins you don't have.
  if amt > coin_balance(auth.uid()) then
    raise exception 'You do not have that many coins.';
  end if;

  insert into job_swaps (household_id, job_id, due_date, from_member, to_member, coins)
    values (hh, p_job_id, p_due_date, auth.uid(), p_to_member, amt)
  on conflict (job_id, due_date, to_member) where status = 'offered'
    do update set coins = excluded.coins, created_at = now()
  returning id into new_id;

  return new_id;
end;
$$;

-- Accept or decline an offer made to you. On accept the coins move immediately,
-- kid to kid, in the same transaction that flips the status.
create or replace function decide_swap(p_swap_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s        job_swaps%rowtype;
  j        jobs%rowtype;
  lg       job_logs%rowtype;
  from_nm  text;
  to_nm    text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  -- Lock the offer so it can't be decided twice at once.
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

  -- Offers die at the end of the day they're for. (No tidy-up write here: a
  -- raise rolls the whole transaction back, so it would be thrown away anyway.
  -- expire_swaps() sweeps the row on the next load.)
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

  -- If the offerer ticked it off in the meantime, there's nothing to take on.
  -- (tick_job kills open offers, so this is the belt to that pair of braces.)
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

  -- The offerer must still be able to afford it. Lock their profile row first so
  -- two offers accepted at the same second can't both read the same balance and
  -- overdraw it between them.
  perform 1 from profiles where id = s.from_member for update;

  if s.coins > coin_balance(s.from_member) then
    raise exception 'They do not have enough coins any more.';
  end if;

  update job_swaps set status = 'accepted', decided_at = now() where id = s.id;

  -- Any other open offers on the same job today are dead.
  update job_swaps set status = 'expired', decided_at = now()
    where job_id = s.job_id and due_date = s.due_date
      and status = 'offered' and id <> s.id;

  if s.coins > 0 then
    select name into from_nm from profiles where id = s.from_member;
    select name into to_nm   from profiles where id = s.to_member;

    insert into coin_ledger (household_id, member_id, delta, reason, created_by)
      values (s.household_id, s.from_member, -s.coins,
              'Paid ' || coalesce(to_nm, 'someone') || ' to do ' || j.title,
              auth.uid());

    insert into coin_ledger (household_id, member_id, delta, reason, created_by)
      values (s.household_id, s.to_member, s.coins,
              'Doing ' || j.title || ' for ' || coalesce(from_nm, 'someone'),
              auth.uid());
  end if;
end;
$$;

-- Sweep up offers whose day has gone. Cheap; the app calls it on load.
create or replace function expire_swaps()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hh uuid;
begin
  hh := my_household();
  if hh is null then
    return;
  end if;

  update job_swaps
     set status = 'expired', decided_at = now()
   where household_id = hh
     and status = 'offered'
     and due_date < household_today(hh);
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Ticking a job kills any open offer on it — you can't give away work that
--    is already done. (An accepted swap is left alone: it's the record of who
--    the job belongs to today.)
-- ----------------------------------------------------------------------------
create or replace function tick_job(p_job_id uuid, p_due_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j jobs%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  select * into j from jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.';
  end if;
  if j.household_id <> my_household() then
    raise exception 'That job is not in your household.';
  end if;

  insert into job_logs (household_id, job_id, due_date, status, completed_at, completed_by)
    values (j.household_id, p_job_id, p_due_date, 'done', now(), auth.uid())
  on conflict (job_id, due_date) do update
    set status = 'done', completed_at = now(), completed_by = auth.uid();

  update job_swaps
     set status = 'expired', decided_at = now()
   where job_id = p_job_id and due_date = p_due_date and status = 'offered';
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Payday follows the work, not the roster: the coins for a job go to whoever
--    actually owned it that day (the accepter of a swap, else the owner).
-- ----------------------------------------------------------------------------
create or replace function pay_member(p_member_id uuid, p_log_ids uuid[], p_amounts int[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hh  uuid;
  n   int;
  i   int;
  lg  job_logs%rowtype;
  j   jobs%rowtype;
  amt int;
  who uuid;
begin
  if not is_parent() then
    raise exception 'Only a parent can pay coins.';
  end if;

  hh := my_household();
  n := coalesce(array_length(p_log_ids, 1), 0);
  if n <> coalesce(array_length(p_amounts, 1), 0) then
    raise exception 'Mismatched pay lines.';
  end if;

  for i in 1 .. n loop
    amt := greatest(0, coalesce(p_amounts[i], 0));

    -- Lock the row so two parents can't pay the same job at once.
    select * into lg from job_logs where id = p_log_ids[i] for update;
    if not found then continue; end if;
    if lg.household_id <> hh then
      raise exception 'That job is not in your household.';
    end if;
    if lg.status <> 'done' or lg.paid_at is not null then
      continue; -- not payable, or already paid
    end if;

    select * into j from jobs where id = lg.job_id;

    -- The day's effective owner, not jobs.owner_id.
    who := effective_owner(lg.job_id, lg.due_date);
    if who is distinct from p_member_id then
      continue; -- this log isn't for the member being paid
    end if;

    update job_logs set paid_at = now(), coins_awarded = amt where id = lg.id;

    if amt > 0 then
      insert into coin_ledger (household_id, member_id, delta, reason, created_by)
        values (hh, p_member_id, amt, coalesce(j.title, 'Job'), auth.uid());
    end if;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Row Level Security. Everyone in the house can READ swaps (that's how the
--    parents see them, quietly). Nobody can write one directly: there are no
--    insert/update/delete policies, so every write must go through the
--    security-definer functions above.
-- ----------------------------------------------------------------------------
alter table job_swaps enable row level security;

drop policy if exists job_swaps_select on job_swaps;
create policy job_swaps_select on job_swaps
  for select using (household_id = my_household());

grant select on job_swaps to authenticated;
revoke insert, update, delete on job_swaps from authenticated;

grant execute on function offer_swap(uuid, date, uuid, int) to authenticated;
grant execute on function decide_swap(uuid, boolean)         to authenticated;
grant execute on function expire_swaps()                     to authenticated;
grant execute on function effective_owner(uuid, date)        to authenticated;
grant execute on function household_today(uuid)              to authenticated;
grant execute on function tick_job(uuid, date)               to authenticated;
grant execute on function pay_member(uuid, uuid[], int[])    to authenticated;

-- ----------------------------------------------------------------------------
-- 7. Realtime: an offer should land on the other kid's phone without a refresh.
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'job_swaps'
  ) then
    alter publication supabase_realtime add table public.job_swaps;
  end if;
end $$;
