-- ============================================================================
-- Family HQ v5 — Pass 2: the job pool
-- Unowned jobs anyone can claim for the coins. A claim makes you the job's
-- effective owner for that day — jobs.owner_id is never touched, and the same
-- effective_owner() machinery the swaps use carries it through to Payday.
-- ADDITIVE and idempotent.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. A claim: one member takes an unowned job for a day. The unique index means
--    two kids can't claim the same job on the same day.
-- ----------------------------------------------------------------------------
create table if not exists job_claims (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  job_id       uuid not null references jobs (id) on delete cascade,
  due_date     date not null,
  member_id    uuid not null references profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (job_id, due_date)
);
create index if not exists job_claims_household_date_idx on job_claims (household_id, due_date);
create index if not exists job_claims_member_idx on job_claims (member_id);

-- ----------------------------------------------------------------------------
-- 2. effective_owner now also honours a claim: accepted swap, else claim, else
--    the standing owner. (A pool job has no owner, so it can't be swapped —
--    the two never collide.)
-- ----------------------------------------------------------------------------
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
    (select j.owner_id from jobs j where j.id = p_job_id)
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. Claiming. Always for the caller — a kid can't claim on someone else's
--    behalf — and never something already owned, already claimed, or already
--    done. The unique index is the backstop against a claim race.
-- ----------------------------------------------------------------------------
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
  if j.owner_id is not null then
    raise exception 'That job already has an owner.';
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

-- ----------------------------------------------------------------------------
-- 4. RLS: everyone in the house reads claims (that's how the pool empties on
--    every screen). No direct writes — claiming goes through claim_job.
-- ----------------------------------------------------------------------------
alter table job_claims enable row level security;

drop policy if exists job_claims_select on job_claims;
create policy job_claims_select on job_claims
  for select using (household_id = my_household());

grant select on job_claims to authenticated;
revoke insert, update, delete on job_claims from authenticated;

grant execute on function claim_job(uuid, date) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Realtime: a claim should clear the job from everyone's pool at once.
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'job_claims'
  ) then
    alter publication supabase_realtime add table public.job_claims;
  end if;
end $$;
