import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobClaim, JobSwap } from "./types";

/** One completed, unpaid job — a line a parent can pay at Payday. */
export interface PayLine {
  logId: string;
  jobId: string;
  dueDate: string;
  title: string;
  coinValue: number;
  /** Who actually owned the job that day: the swap accepter, else the owner. */
  ownerId: string;
  /** The standing owner, when the job was swapped that day. */
  swappedFrom: string | null;
  completedBy: string | null;
}

interface JobBit {
  id: string;
  title: string;
  coin_value: number;
  owner_id: string | null;
}

interface LogRow {
  id: string;
  job_id: string;
  due_date: string;
  completed_by: string | null;
  job: JobBit | JobBit[];
}

/**
 * Every done-but-unpaid job in the window, with the coins pointed at whoever
 * actually did the work. Payday reads this, and a kid's "pending" number is
 * their slice of it. Omit the dates for everything outstanding.
 */
export async function fetchDoneUnpaid(
  supabase: SupabaseClient,
  householdId: string,
  startISO?: string,
  endISO?: string,
): Promise<PayLine[]> {
  let query = supabase
    .from("job_logs")
    .select(
      "id, job_id, due_date, completed_by, job:jobs!inner(id, title, coin_value, owner_id)",
    )
    .eq("household_id", householdId)
    .eq("status", "done")
    .is("paid_at", null);

  if (startISO) query = query.gte("due_date", startISO);
  if (endISO) query = query.lte("due_date", endISO);

  const [logsRes, swapsRes, claimsRes] = await Promise.all([
    query,
    supabase
      .from("job_swaps")
      .select("*")
      .eq("household_id", householdId)
      .eq("status", "accepted"),
    supabase.from("job_claims").select("*").eq("household_id", householdId),
  ]);

  const swaps = (swapsRes.data ?? []) as JobSwap[];
  const claims = (claimsRes.data ?? []) as JobClaim[];

  const lines: PayLine[] = [];
  for (const row of (logsRes.data ?? []) as LogRow[]) {
    // The embedded to-one relation comes back as an object (or array, defensively).
    const job = Array.isArray(row.job) ? row.job[0] : row.job;
    if (!job) continue;

    const swap = swaps.find(
      (s) => s.job_id === row.job_id && s.due_date === row.due_date,
    );
    const claim = claims.find(
      (c) => c.job_id === row.job_id && c.due_date === row.due_date,
    );
    // Follows the work: swap accepter, else pool claimer, else the owner.
    const ownerId = swap ? swap.to_member : claim ? claim.member_id : job.owner_id;
    if (!ownerId || job.coin_value <= 0) continue;

    lines.push({
      logId: row.id,
      jobId: row.job_id,
      dueDate: row.due_date,
      title: job.title,
      coinValue: job.coin_value,
      ownerId,
      swappedFrom: swap ? swap.from_member : null,
      completedBy: row.completed_by,
    });
  }

  lines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return lines;
}

/**
 * Coins a member has earned but not yet been paid. Balance is money in hand;
 * this is money owed — and it follows the work, so a job you took on in a swap
 * counts for you, not for the kid whose name is on the roster.
 */
export async function fetchPendingCoins(
  supabase: SupabaseClient,
  householdId: string,
  memberId: string,
): Promise<number> {
  const lines = await fetchDoneUnpaid(supabase, householdId);
  return lines
    .filter((l) => l.ownerId === memberId)
    .reduce((sum, l) => sum + l.coinValue, 0);
}
