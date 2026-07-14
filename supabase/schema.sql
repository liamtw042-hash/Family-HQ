-- ============================================================================
-- Family HQ — full database schema
-- Paste this whole file into the Supabase SQL editor and run it once.
-- Safe to re-run: it drops and recreates policies/functions.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------

create table if not exists households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  join_code   text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  household_id  uuid not null references households (id) on delete cascade,
  name          text not null,
  role          text not null default 'child' check (role in ('parent', 'child')),
  color         text not null default '#0D9488',
  created_at    timestamptz not null default now()
);
create index if not exists profiles_household_idx on profiles (household_id);

create table if not exists jobs (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households (id) on delete cascade,
  title          text not null,
  description    text,
  owner_id       uuid references profiles (id) on delete set null,
  category       text,
  est_minutes    int,
  frequency      text not null default 'daily'
                   check (frequency in ('daily', 'weekdays', 'weekends', 'custom')),
  days           int[] not null default '{}',      -- 0 = Sunday .. 6 = Saturday
  due_time       time,
  reminder_times text[] not null default '{}',
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
create index if not exists jobs_household_idx on jobs (household_id);
create index if not exists jobs_owner_idx on jobs (owner_id);

create table if not exists job_logs (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households (id) on delete cascade,
  job_id        uuid not null references jobs (id) on delete cascade,
  due_date      date not null,
  status        text not null default 'todo'
                  check (status in ('todo', 'in_progress', 'done', 'skipped')),
  completed_at  timestamptz,
  completed_by  uuid references profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (job_id, due_date)                         -- one row per job per day
);
create index if not exists job_logs_household_idx on job_logs (household_id);
create index if not exists job_logs_due_date_idx on job_logs (due_date);

-- For databases created before completed_by existed (create table above is a
-- no-op once the table exists, so migrate the column in explicitly).
alter table job_logs
  add column if not exists completed_by uuid references profiles (id) on delete set null;

create table if not exists shopping_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name         text not null,
  category     text not null default 'Other',
  added_by     uuid references profiles (id) on delete set null,
  checked      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists shopping_items_household_idx on shopping_items (household_id);

create table if not exists dinner_slots (
  household_id uuid not null references households (id) on delete cascade,
  weekday      int not null check (weekday between 0 and 6),   -- 0 = Sunday
  cook_id      uuid references profiles (id) on delete set null,
  meal         text,
  primary key (household_id, weekday)
);

-- ----------------------------------------------------------------------------
-- Helper functions (security definer so RLS on profiles can't recurse)
-- ----------------------------------------------------------------------------

create or replace function my_household()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select household_id from profiles where id = auth.uid();
$$;

create or replace function is_parent()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role = 'parent'
  );
$$;

-- Generate a 6-char join code from an unambiguous alphabet (no 0/O/1/I).
create or replace function gen_join_code()
returns text
language plpgsql
as $$
declare
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  result   text := '';
  i        int;
begin
  for i in 1..6 loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return result;
end;
$$;

-- ----------------------------------------------------------------------------
-- Onboarding functions. RLS blocks a direct profile insert, so these run as
-- security definer to bootstrap a member into a household.
-- ----------------------------------------------------------------------------

create or replace function create_household(household_name text, member_name text)
returns text                                   -- returns the new join code
language plpgsql
security definer
set search_path = public
as $$
declare
  hh_id uuid;
  code  text;
  d     int;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'You already belong to a family.';
  end if;

  if coalesce(trim(household_name), '') = '' then
    raise exception 'Give your family a name.';
  end if;
  if coalesce(trim(member_name), '') = '' then
    raise exception 'Tell us your name.';
  end if;

  loop
    code := gen_join_code();
    exit when not exists (select 1 from households where join_code = code);
  end loop;

  insert into households (name, join_code)
    values (trim(household_name), code)
    returning id into hh_id;

  insert into profiles (id, household_id, name, role, color)
    values (auth.uid(), hh_id, trim(member_name), 'parent', '#0D9488');

  -- Seed all seven dinner slots up front.
  for d in 0..6 loop
    insert into dinner_slots (household_id, weekday) values (hh_id, d);
  end loop;

  return code;
end;
$$;

create or replace function join_household(code text, member_name text, member_role text)
returns text                                   -- returns the household name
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

  if member_role not in ('parent', 'child') then
    raise exception 'Pick parent or kid.';
  end if;

  select * into hh from households where join_code = upper(trim(code));
  if not found then
    raise exception 'No family found with that code.';
  end if;

  picked := colors[1 + floor(random() * array_length(colors, 1))::int];

  insert into profiles (id, household_id, name, role, color)
    values (auth.uid(), hh.id, trim(member_name), member_role, picked);

  return hh.name;
end;
$$;

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------

alter table households      enable row level security;
alter table profiles        enable row level security;
alter table jobs            enable row level security;
alter table job_logs        enable row level security;
alter table shopping_items  enable row level security;
alter table dinner_slots    enable row level security;

-- households ------------------------------------------------------------------
drop policy if exists households_select on households;
create policy households_select on households
  for select using (id = my_household());

-- profiles --------------------------------------------------------------------
-- Inserts happen only through the security-definer functions above.
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles
  for select using (household_id = my_household());

drop policy if exists profiles_update_self on profiles;
create policy profiles_update_self on profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- jobs — everyone reads, only parents write --------------------------------
drop policy if exists jobs_select on jobs;
create policy jobs_select on jobs
  for select using (household_id = my_household());

drop policy if exists jobs_insert on jobs;
create policy jobs_insert on jobs
  for insert with check (is_parent() and household_id = my_household());

drop policy if exists jobs_update on jobs;
create policy jobs_update on jobs
  for update using (is_parent() and household_id = my_household())
  with check (is_parent() and household_id = my_household());

drop policy if exists jobs_delete on jobs;
create policy jobs_delete on jobs
  for delete using (is_parent() and household_id = my_household());

-- job_logs — anyone in the house can tick a job off -----------------------
drop policy if exists job_logs_select on job_logs;
create policy job_logs_select on job_logs
  for select using (household_id = my_household());

drop policy if exists job_logs_insert on job_logs;
create policy job_logs_insert on job_logs
  for insert with check (household_id = my_household());

drop policy if exists job_logs_update on job_logs;
create policy job_logs_update on job_logs
  for update using (household_id = my_household())
  with check (household_id = my_household());

-- shopping_items — anyone can add and tick off (deliberate) ----------------
drop policy if exists shopping_select on shopping_items;
create policy shopping_select on shopping_items
  for select using (household_id = my_household());

drop policy if exists shopping_insert on shopping_items;
create policy shopping_insert on shopping_items
  for insert with check (household_id = my_household());

drop policy if exists shopping_update on shopping_items;
create policy shopping_update on shopping_items
  for update using (household_id = my_household())
  with check (household_id = my_household());

drop policy if exists shopping_delete on shopping_items;
create policy shopping_delete on shopping_items
  for delete using (household_id = my_household());

-- dinner_slots — everyone reads, only parents edit -------------------------
drop policy if exists dinner_select on dinner_slots;
create policy dinner_select on dinner_slots
  for select using (household_id = my_household());

drop policy if exists dinner_update on dinner_slots;
create policy dinner_update on dinner_slots
  for update using (is_parent() and household_id = my_household())
  with check (is_parent() and household_id = my_household());

-- ----------------------------------------------------------------------------
-- Grants (RLS still governs every row; these just expose the API surface)
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all routines in schema public to authenticated, anon;
