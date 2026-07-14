export type Role = "parent" | "child";
export type Frequency = "daily" | "weekdays" | "weekends" | "custom";
export type JobStatus = "todo" | "in_progress" | "done" | "skipped" | "excused";
export type RequestStatus = "pending" | "approved" | "declined";
export type SwapStatus = "offered" | "accepted" | "declined" | "expired";

export interface Household {
  id: string;
  name: string;
  join_code: string;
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
  coin_value: number;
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
  paid_at: string | null;
  coins_awarded: number | null;
  created_at: string;
}

/**
 * One kid offering a job to another for a day, with coins attached. An accepted
 * swap makes the accepter the job's owner for that day only — jobs.owner_id is
 * never touched.
 */
export interface JobSwap {
  id: string;
  household_id: string;
  job_id: string;
  due_date: string;
  from_member: string;
  to_member: string;
  coins: number;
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

export interface CoinEntry {
  id: string;
  household_id: string;
  member_id: string;
  delta: number;
  reason: string;
  created_by: string | null;
  created_at: string;
}

export interface Privilege {
  id: string;
  household_id: string;
  title: string;
  cost: number;
  active: boolean;
  created_at: string;
}

export interface PrivilegeRequest {
  id: string;
  household_id: string;
  privilege_id: string;
  member_id: string;
  status: RequestStatus;
  note: string | null;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
}
