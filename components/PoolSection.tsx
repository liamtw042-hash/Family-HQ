"use client";

import { SectionLabel } from "@/components/ui";
import { formatTime } from "@/lib/dates";
import type { DayJob } from "@/lib/hooks";

/** Unowned jobs anyone can take on. Hidden when the pool is empty. */
export function PoolSection({
  pool,
  onClaim,
}: {
  pool: DayJob[];
  onClaim: (jobId: string) => void;
}) {
  if (pool.length === 0) return null;

  return (
    <>
      <SectionLabel>Up for grabs</SectionLabel>
      <ul className="space-y-2.5 px-5">
        {pool.map((d) => (
          <li key={d.job.id}>
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.job.title}</p>
                <p className="text-sm text-ink-soft">
                  {[d.job.category, d.job.due_time && `by ${formatTime(d.job.due_time)}`]
                    .filter(Boolean)
                    .join(" · ") || "Anyone can take this"}
                </p>
              </div>
              <button
                onClick={() => onClaim(d.job.id)}
                className="shrink-0 rounded-xl bg-ink px-5 py-2 text-sm font-semibold text-white"
              >
                Claim
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
