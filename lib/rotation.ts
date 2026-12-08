import { isDueToday } from "./dates";
import type { Job } from "./types";

/**
 * Whose turn a rotating job is on a date. The mirror of rotation_owner() in the
 * database, so the app and the server always agree:
 *
 *  - rotation_every "due":  the turn moves on every time the job is due
 *  - rotation_every "week": the turn moves on each Monday
 *
 * Null for a job that doesn't rotate.
 */
export function rotationOwnerId(
  job: Pick<Job, "rotation" | "rotation_every" | "rotation_start" | "created_at" | "frequency" | "days">,
  dateISO: string,
): string | null {
  const people = job.rotation ?? [];
  const n = people.length;
  if (n === 0) return null;

  const start = job.rotation_start ?? job.created_at.slice(0, 10);
  let steps: number;

  if (job.rotation_every === "week") {
    steps = Math.round((dayNumber(mondayOf(dateISO)) - dayNumber(mondayOf(start))) / 7);
  } else if (dateISO >= start) {
    steps = countDue(job, start, dateISO); // [start, date)
  } else {
    steps = -countDue(job, dateISO, start); // [date, start)
  }

  return people[((steps % n) + n) % n];
}

/** Everyone's next few turns, starting today, for "who's on next" lists. */
export function upcomingTurns(
  job: Pick<Job, "rotation" | "rotation_every" | "rotation_start" | "created_at" | "frequency" | "days">,
  fromISO: string,
  count: number,
): { dateISO: string; memberId: string }[] {
  const out: { dateISO: string; memberId: string }[] = [];
  let d = fromISO;
  for (let i = 0; i < 60 && out.length < count; i += 1) {
    if (isDueToday(job, toLocalDate(d))) {
      const who = rotationOwnerId(job, d);
      if (who) out.push({ dateISO: d, memberId: who });
    }
    d = addDays(d, 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Date helpers that work on plain YYYY-MM-DD strings, so no timezone can shift
// a day by accident.
// ---------------------------------------------------------------------------

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function fromDayNumber(n: number): string {
  const dt = new Date(n * 86_400_000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(iso: string, days: number): string {
  return fromDayNumber(dayNumber(iso) + days);
}

function mondayOf(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
}

function toLocalDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function countDue(
  job: Pick<Job, "frequency" | "days">,
  fromISO: string,
  toISO: string,
): number {
  let count = 0;
  for (let n = dayNumber(fromISO), end = dayNumber(toISO); n < end; n += 1) {
    if (isDueToday(job, toLocalDate(fromDayNumber(n)))) count += 1;
  }
  return count;
}
