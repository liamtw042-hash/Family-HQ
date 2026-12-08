export type Role = "parent" | "child" | "kitchen";
export type Frequency = "daily" | "weekdays" | "weekends" | "custom";
export type JobStatus = "todo" | "in_progress" | "done" | "skipped" | "excused";
export type SwapStatus = "offered" | "accepted" | "declined" | "expired";
export type RotationEvery = "due" | "week";
export type PetKind = "fed_am" | "fed_pm" | "walked";

export interface Household {
  id: string;
  name: string;
  join_code: string;
  timezone: string;
  pet_name: string;
  /** Collection day, 0 = Sunday. Bins go out the night before. Null = not set. */
  bin_day: number | null;
  bin_weekly: string;
  bin_alt_a: string;
  bin_alt_b: string;
  /** Any collection date on which bin_alt_a went out. */
  bin_alt_anchor: string | null;
  solar_threshold_w: number;
  location_name: string;
  location_lat: number;
  location_lon: number;
  created_at: string;
}

export interface Profile {
  id: string;
  household_id: string;
  name: string;
  role: Role;
  color: string;
  wrap_time: string | null;
  created_at: string;
}

export interface Job {
  id: string;
  household_id: string;
  title: string;
  description: string | null;
  owner_id: string | null;
  category: string | null;
  est_minutes: number | null;
  frequency: Frequency;
  days: number[];
  due_time: string | null;
  reminder_times: string[];
  /** People who take turns at this job, in order. Empty = a fixed owner (or the pool). */
  rotation: string[];
  /** "due": the turn moves on every time it's due. "week": it moves on each Monday. */
  rotation_every: RotationEvery;
  rotation_start: string | null;
  active: boolean;
  created_at: string;
}

export interface JobLog {
  id: string;
  household_id: string;
  job_id: string;
  due_date: string;
  status: JobStatus;
  completed_at: string | null;
  completed_by: string | null;
  created_at: string;
}

/**
 * One kid offering a job to another for a day. An accepted swap makes the
 * accepter the job's owner for that day only — jobs.owner_id is never touched.
 * A parent changing whose turn it is is stored the same way.
 */
export interface JobSwap {
  id: string;
  household_id: string;
  job_id: string;
  due_date: string;
  from_member: string;
  to_member: string;
  status: SwapStatus;
  created_at: string;
  decided_at: string | null;
}

/** One member taking an unowned "pool" job for a day. */
export interface JobClaim {
  id: string;
  household_id: string;
  job_id: string;
  due_date: string;
  member_id: string;
  created_at: string;
}

export interface ShoppingItem {
  id: string;
  household_id: string;
  name: string;
  category: string;
  added_by: string | null;
  checked: boolean;
  for_meal: string | null;
  created_at: string;
}

export interface DinnerSlot {
  household_id: string;
  weekday: number;
  cook_id: string | null;
  meal: string | null;
  ingredients: string[];
}

export interface PetLog {
  id: string;
  household_id: string;
  log_date: string;
  kind: PetKind;
  done_by: string | null;
  done_at: string;
}

export interface HouseholdCalendar {
  id: string;
  household_id: string;
  name: string;
  color: string;
  url: string;
  created_at: string;
}
