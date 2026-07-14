-- ============================================================================
-- Family HQ v2 — accountability, coins, privileges
-- ADDITIVE migration. Paste into the Supabase SQL editor on top of the existing
-- database. Safe to re-run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Jobs get a coin value
-- ----------------------------------------------------------------------------
alter table jobs add column if not exists coin_value int not null default 0;

-- ----------------------------------------------------------------------------
-- 2. job_logs gains an 'excused' status
-- ----------------------------------------------------------------------------
alter table job_logs drop constraint if exists job_logs_status_check;
alter table job_logs add constraint job_logs_status_check
  check (status in ('todo', 'in_progress', 'done', 'skipped', 'excused'));

-- ----------------------------------------------------------------------------
-- 3. Coin ledger — append-only. Balance is always sum(delta); never stored.
-- ----------------------------------------------------------------------------
create table if not exists coin_ledger (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  member_id    uuid not null references profiles (id) on delete cascade,
  delta        int not null,
  reason       text not null default '',
  created_by   uuid references profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists coin_ledger_household_idx on coin_ledger (household_id);
create index if not exists coin_ledger_member_idx on coin_ledger (member_id);

-- ----------------------------------------------------------------------------
-- 4. Privileges — what coins buy
-- ----------------------------------------------------------------------------
create table if not exists privileges (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  title        text not null,
  cost         int not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create index if not exists privileges_household_idx on privileges (household_id);

-- ----------------------------------------------------------------------------
-- 5. Privilege requests
-- ----------------------------------------------------------------------------
create table if not exists privilege_requests (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households (id) on delete cascade,
  privilege_id  uuid not null references privileges (id) on delete cascade,
  member_id     uuid not null references profiles (id) on delete cascade,
  status        text not null default 'pending'
                  check (status in ('pending', 'approved', 'declined')),
  note          text,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid references profiles (id) on delete set null
);
create index if not exists privilege_requests_household_idx on privilege_requests (household_id);
create index if not exists privilege_requests_member_idx on privilege_requests (member_id);

-- ----------------------------------------------------------------------------
-- 6. Functions. All coin movement runs through security-definer functions so a
--    child can't POST arbitrary ledger rows at the API directly.
-- ----------------------------------------------------------------------------

-- Tick a job done: write the job_logs row AND credit the owner, atomically.
-- Only credits on the todo -> done transition, so repeated ticks never double-pay.
create or replace function tick_job(p_job_id uuid, p_due_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j        jobs%rowtype;
  existing job_logs%rowtype;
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

  select * into existing from job_logs where job_id = p_job_id and due_date = p_due_date;
  if found and existing.status = 'done' then
    return; -- already done; do nothing
  end if;

  insert into job_logs (household_id, job_id, due_date, status, completed_at, completed_by)
    values (j.household_id, p_job_id, p_due_date, 'done', now(), auth.uid())
  on conflict (job_id, due_date) do update
    set status = 'done', completed_at = now(), completed_by = auth.uid();

  if j.owner_id is not null and coalesce(j.coin_value, 0) <> 0 then
    insert into coin_ledger (household_id, member_id, delta, reason, created_by)
      values (j.household_id, j.owner_id, j.coin_value, j.title, auth.uid());
  end if;
end;
$$;

-- Untick a job: revert the row and write a compensating -coin_value ledger row.
-- The ledger is append-only, so we never delete the original credit.
create or replace function untick_job(p_job_id uuid, p_due_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j        jobs%rowtype;
  existing job_logs%rowtype;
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

  select * into existing from job_logs where job_id = p_job_id and due_date = p_due_date;

  if not found or existing.status <> 'done' then
    if found then
      update job_logs set status = 'todo', completed_at = null, completed_by = null
        where job_id = p_job_id and due_date = p_due_date;
    end if;
    return; -- wasn't done, so nothing to compensate
  end if;

  update job_logs set status = 'todo', completed_at = null, completed_by = null
    where job_id = p_job_id and due_date = p_due_date;

  if j.owner_id is not null and coalesce(j.coin_value, 0) <> 0 then
    insert into coin_ledger (household_id, member_id, delta, reason, created_by)
      values (j.household_id, j.owner_id, -j.coin_value, j.title, auth.uid());
  end if;
end;
$$;

-- Excuse a missed job (parent decision). No coins move.
create or replace function excuse_job(p_job_id uuid, p_due_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j jobs%rowtype;
begin
  if not is_parent() then
    raise exception 'Only a parent can excuse a job.';
  end if;

  select * into j from jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.';
  end if;
  if j.household_id <> my_household() then
    raise exception 'That job is not in your household.';
  end if;

  insert into job_logs (household_id, job_id, due_date, status)
    values (j.household_id, p_job_id, p_due_date, 'excused')
  on conflict (job_id, due_date) do update
    set status = 'excused', completed_at = null, completed_by = null;
end;
$$;

-- Approve or decline a privilege request. On approve, spend the coins atomically.
create or replace function decide_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req  privilege_requests%rowtype;
  priv privileges%rowtype;
begin
  if not is_parent() then
    raise exception 'Only a parent can decide requests.';
  end if;

  select * into req from privilege_requests where id = p_request_id;
  if not found then
    raise exception 'Request not found.';
  end if;
  if req.household_id <> my_household() then
    raise exception 'That request is not in your household.';
  end if;
  if req.status <> 'pending' then
    raise exception 'That request has already been decided.';
  end if;

  if p_approve then
    select * into priv from privileges where id = req.privilege_id;
    update privilege_requests
      set status = 'approved', decided_at = now(), decided_by = auth.uid(), note = p_note
      where id = p_request_id;
    insert into coin_ledger (household_id, member_id, delta, reason, created_by)
      values (req.household_id, req.member_id, -coalesce(priv.cost, 0),
              coalesce(priv.title, 'Privilege'), auth.uid());
  else
    update privilege_requests
      set status = 'declined', decided_at = now(), decided_by = auth.uid(), note = p_note
      where id = p_request_id;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Row Level Security
-- ----------------------------------------------------------------------------

-- job_logs: all writes now go through the security-definer functions above,
-- so remove direct client insert/update. Reads stay household-scoped.
drop policy if exists job_logs_insert on job_logs;
drop policy if exists job_logs_update on job_logs;

alter table coin_ledger        enable row level security;
alter table privileges         enable row level security;
alter table privilege_requests enable row level security;

-- coin_ledger — parents see all; kids see only their own. Manual inserts are
-- parent-only; automatic credits arrive via tick_job (security definer).
drop policy if exists coin_ledger_select on coin_ledger;
create policy coin_ledger_select on coin_ledger
  for select using (
    household_id = my_household() and (is_parent() or member_id = auth.uid())
  );

drop policy if exists coin_ledger_insert on coin_ledger;
create policy coin_ledger_insert on coin_ledger
  for insert with check (is_parent() and household_id = my_household());
-- No update/delete policy: the ledger is append-only.

-- privileges — everyone reads, parents write.
drop policy if exists privileges_select on privileges;
create policy privileges_select on privileges
  for select using (household_id = my_household());

drop policy if exists privileges_insert on privileges;
create policy privileges_insert on privileges
  for insert with check (is_parent() and household_id = my_household());

drop policy if exists privileges_update on privileges;
create policy privileges_update on privileges
  for update using (is_parent() and household_id = my_household())
  with check (is_parent() and household_id = my_household());

drop policy if exists privileges_delete on privileges;
create policy privileges_delete on privileges
  for delete using (is_parent() and household_id = my_household());

-- privilege_requests — kids create and read their own; parents read all and
-- (via decide_request) update. Kids can't change status.
drop policy if exists privilege_requests_select on privilege_requests;
create policy privilege_requests_select on privilege_requests
  for select using (
    household_id = my_household() and (is_parent() or member_id = auth.uid())
  );

drop policy if exists privilege_requests_insert on privilege_requests;
create policy privilege_requests_insert on privilege_requests
  for insert with check (
    household_id = my_household() and member_id = auth.uid()
  );

drop policy if exists privilege_requests_update on privilege_requests;
create policy privilege_requests_update on privilege_requests
  for update using (is_parent() and household_id = my_household())
  with check (is_parent() and household_id = my_household());

-- ----------------------------------------------------------------------------
-- 8. Grants (RLS still governs every row)
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on coin_ledger to authenticated;
grant select, insert, update, delete on privileges to authenticated;
grant select, insert, update, delete on privilege_requests to authenticated;

grant execute on function tick_job(uuid, date) to authenticated;
grant execute on function untick_job(uuid, date) to authenticated;
grant execute on function excuse_job(uuid, date) to authenticated;
grant execute on function decide_request(uuid, boolean, text) to authenticated;
