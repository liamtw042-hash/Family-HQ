import type { Job, JobLog, JobSwap, Profile } from "./types";

/**
 * The one rule for "whose job is this today", used everywhere — the mirror of
 * the effective_owner() function in the database. A job handed to someone else
 * for a day belongs to them for that day; jobs.owner_id never moves.
 */
export function effectiveOwnerId(
  job: Job,
  dueDate: string,
  swaps: JobSwap[],
): string | null {
  const accepted = swaps.find(
    (s) =>
      s.job_id === job.id && s.due_date === dueDate && s.status === "accepted",
  );
  return accepted ? accepted.to_member : job.owner_id;
}

/** The accepted swap that moved this job today, if there was one. */
export function acceptedSwapFor(
  job: Job,
  dueDate: string,
  swaps: JobSwap[],
): JobSwap | null {
  return (
    swaps.find(
      (s) =>
        s.job_id === job.id && s.due_date === dueDate && s.status === "accepted",
    ) ?? null
  );
}

/** An offer on this job that is still waiting on an answer. */
export function openOfferFor(
  job: Job,
  dueDate: string,
  swaps: JobSwap[],
): JobSwap | null {
  return (
    swaps.find(
      (s) =>
        s.job_id === job.id && s.due_date === dueDate && s.status === "offered",
    ) ?? null
  );
}

/**
 * Who ticked this off, when it wasn't the person the job belonged to that day.
 * Null when nobody ticked it, or when the owner did it themselves — the label
 * is only worth showing when someone else stepped in.
 */
export function tickedByName(
  log: JobLog | undefined,
  ownerId: string | null,
  members: Profile[],
): string | null {
  if (!log || log.status !== "done" || !log.completed_by) return null;
  if (log.completed_by === ownerId) return null;
  return members.find((m) => m.id === log.completed_by)?.name ?? null;
}

/** "8 coins" / "1 coin" / "no coins". */
export function coinsLabel(coins: number): string {
  if (coins === 0) return "no coins";
  return `${coins} ${coins === 1 ? "coin" : "coins"}`;
}
