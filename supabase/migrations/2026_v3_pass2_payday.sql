-- ============================================================================
-- Family HQ v3 — Pass 2: coins are awarded by a parent, not by the app
-- Ticking a job is now free. Coins move only when a parent runs Payday.
-- ADDITIVE and idempotent. Paste into the Supabase SQL editor and run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Track what's been paid, and how much, per completed job.
-- ----------------------------------------------------------------------------
alter table job_logs add column if not exists paid_at       timestamptz;
alter table job_logs add column if not exists coins_awarded int;

-- Backfill: every job already ticked done was auto-credited under the old
-- model (a coin_ledger row exists for it). Stamp those rows paid so Payday
-- won't offer them again and let a parent pay a second time for the same work.
-- Runs once; on re-run there are no unpaid done rows left to touch.
update job_logs
  set paid_at = now()
  where status = 'done' and paid_at is null;

-- ----------------------------------------------------------------------------
-- 2. Rip the auto-credit out of tick/untick. Ticking only sets status now.
--    paid_at / coins_awarded are deliberately left untouched here, so a job
--    that was already paid stays paid even if it's unticked and re-ticked —
--    Payday never offers it again.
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
end;
$$;

create or replace function untick_job(p_job_id uuid, p_due_date date)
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

  update job_logs set status = 'todo', completed_at = null, completed_by = null
    where job_id = p_job_id and due_date = p_due_date;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Payday. A parent reviews completed-but-unpaid jobs and pays a chosen
--    amount per line. One call = one transaction: it writes the ledger rows
--    and stamps those job_logs paid so they can never be paid twice.
--
--    p_log_ids[i] is paid p_amounts[i] coins (0 = worked but not paid).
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
    if j.owner_id is distinct from p_member_id then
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

grant execute on function pay_member(uuid, uuid[], int[]) to authenticated;
