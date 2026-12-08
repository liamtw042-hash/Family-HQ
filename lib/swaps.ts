import { rotationOwnerId } from "./rotation";
import type { Job, JobClaim, JobLog, JobSwap, Profile } from "./types";

/**
 * The one rule for "whose job is this today", used everywhere — the mirror of
 * the effective_owner() function in the database: an accepted swap, else a pool
 * claim, else whose turn it is, else the standing owner. jobs.owner_id never moves.
 */
export function effectiveOwnerId(
  job: Job,
  dueDate: string,
  swaps: JobSwap[],
  claims: JobClaim[] = [],
): string | null {
  const accepted = swaps.find(
    (s) =>
      s.job_id === job.id && s.due_date === dueDate && s.status === "accepted",
  );
  if (accepted) return accepted.to_member;

  const claim = claims.find((c) => c.job_id === job.id && c.due_date === dueDate);
  if (claim) return claim.member_id;

  return rotationOwnerId(job, dueDate) ?? job.owner_id;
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
