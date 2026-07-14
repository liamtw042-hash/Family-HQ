import type { SupabaseClient } from "@supabase/supabase-js";
import { isDueToday, todayISO, weekdayName, datesBetween } from "./dates";
import { effectiveOwnerId, coinsLabel } from "./swaps";
import type { Job, JobClaim, JobLog, JobSwap, Profile } from "./types";

export interface WeekLine {
  title: string;
  day: string;
}

export interface WeekPerson {
  member: Profile;
  done: WeekLine[];
  missed: WeekLine[];
  excused: WeekLine[];
  earned: number;
  spent: number;
  balance: number;
}

export interface WeekSummary {
  people: WeekPerson[];
  swaps: string[];
  claims: string[];
}

interface CoinTotals {
  member_id: string;
  earned: number;
  spent: number;
  balance: number;
}

/**
 * The week as it actually happened, computed from the record. No verdicts: the
 * numbers say what they say. Missed counts only days that have already passed.
 */
export async function fetchWeekSummary(
  supabase: SupabaseClient,
  householdId: string,
  members: Profile[],
  startISO: string,
  endISO: string,
  today: string,
): Promise<WeekSummary> {
  const [jobsRes, logsRes, swapsRes, claimsRes, coinsRes] = await Promise.all([
    supabase.from("jobs").select("*").eq("household_id", householdId),
    supabase
      .from("job_logs")
      .select("*")
      .eq("household_id", householdId)
      .gte("due_date", startISO)
      .lte("due_date", endISO),
    supabase
      .from("job_swaps")
      .select("*")
      .eq("household_id", householdId)
      .eq("status", "accepted")
      .gte("due_date", startISO)
      .lte("due_date", endISO),
    supabase
      .from("job_claims")
      .select("*")
      .eq("household_id", householdId)
      .gte("due_date", startISO)
      .lte("due_date", endISO),
    supabase.rpc("week_coins", { p_start: startISO, p_end: endISO }),
  ]);

  const jobs = (jobsRes.data ?? []) as Job[];
  const logs = (logsRes.data ?? []) as JobLog[];
  const swaps = (swapsRes.data ?? []) as JobSwap[];
  const claims = (claimsRes.data ?? []) as JobClaim[];
  const coins = (coinsRes.data ?? []) as CoinTotals[];

  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const logByKey = new Map(logs.map((l) => [`${l.job_id}|${l.due_date}`, l]));
  const nameOf = (id: string | null) =>
    members.find((m) => m.id === id)?.name ?? "someone";

  const acc = new Map<string, WeekPerson>();
  for (const m of members) {
    acc.set(m.id, {
      member: m,
      done: [],
      missed: [],
      excused: [],
      earned: 0,
      spent: 0,
      balance: 0,
    });
  }
  for (const c of coins) {
    const p = acc.get(c.member_id);
    if (p) {
      p.earned = c.earned;
      p.spent = c.spent;
      p.balance = c.balance;
    }
  }

  // Done — every completed log, credited to whoever actually did it that day.
  for (const l of logs) {
    if (l.status !== "done") continue;
    const job = jobById.get(l.job_id);
    if (!job) continue;
    const owner = effectiveOwnerId(job, l.due_date, swaps, claims) ?? l.completed_by;
    if (!owner) continue;
    acc.get(owner)?.done.push({ title: job.title, day: weekdayName(l.due_date) });
  }

  // Missed / excused — only days that have already passed. Excused is listed as
  // excused, not counted as a miss.
  const lastDay = endISO < today ? endISO : today;
  for (const dISO of datesBetween(startISO, lastDay)) {
    const [y, m, d] = dISO.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    for (const job of jobs) {
      if (!job.active) continue;
      if (dISO < todayISO(new Date(job.created_at))) continue; // didn't exist yet
      if (!isDueToday(job, date)) continue;
      const log = logByKey.get(`${job.id}|${dISO}`);
      if (log && log.status === "done") continue;
      const owner = effectiveOwnerId(job, dISO, swaps, claims);
      if (!owner) continue; // a pool job nobody took isn't a person's miss
      const bucket = log && log.status === "excused" ? "excused" : "missed";
      acc.get(owner)?.[bucket].push({ title: job.title, day: weekdayName(dISO) });
    }
  }

  const swapLines = swaps.map((s) => {
    const base = `${nameOf(s.from_member)}'s ${jobById.get(s.job_id)?.title ?? "a job"} → ${nameOf(s.to_member)}`;
    return s.coins > 0 ? `${base} · ${coinsLabel(s.coins)}` : base;
  });

  const claimLines = claims.map(
    (c) => `${jobById.get(c.job_id)?.title ?? "a job"} — ${nameOf(c.member_id)}`,
  );

  return {
    people: members.map((m) => acc.get(m.id)!),
    swaps: swapLines,
    claims: claimLines,
  };
}
