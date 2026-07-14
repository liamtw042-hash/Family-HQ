"use client";

import { useEffect, useMemo, useState } from "react";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { PageHeader, EmptyState, Card } from "@/components/ui";
import { AddJobForm } from "@/components/AddJobForm";
import { MissedJobs } from "@/components/MissedJobs";
import { useJobs } from "@/lib/hooks";
import { frequencyLabel, formatTime } from "@/lib/dates";
import type { Job, Profile } from "@/lib/types";

type View = "all" | "missed";

export default function JobsPage() {
  const { household, members, isParent, refreshMembers } = useHousehold();
  const { jobs, loaded, addJob, deleteJob } = useJobs(household.id);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<View>("all");

  // Pick up anyone who joined since this device last loaded, so the "who does
  // it?" list is current before a parent assigns a job.
  useEffect(() => {
    refreshMembers();
  }, [refreshMembers]);

  // Group jobs by owner, keeping member order; unassigned last.
  const groups = useMemo(() => {
    const byOwner = new Map<string | null, Job[]>();
    for (const job of jobs) {
      const key = job.owner_id;
      if (!byOwner.has(key)) byOwner.set(key, []);
      byOwner.get(key)!.push(job);
    }
    const ordered: { member: Profile | null; jobs: Job[] }[] = members
      .filter((m) => byOwner.has(m.id))
      .map((m) => ({ member: m, jobs: byOwner.get(m.id)! }));
    if (byOwner.has(null)) {
      ordered.push({ member: null, jobs: byOwner.get(null)! });
    }
    return ordered;
  }, [jobs, members]);

  return (
    <div>
      <PageHeader
        title="Jobs"
        subtitle="Who does what around here."
        action={
          isParent && view === "all" && !adding ? (
            <button
              onClick={() => setAdding(true)}
              className="mt-1 shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white"
            >
              + Add
            </button>
          ) : undefined
        }
      />

      {isParent && (
        <div className="px-5 pb-1 pt-1">
          <div className="flex rounded-xl border border-line bg-white p-1">
            {(["all", "missed"] as View[]).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
                  view === v ? "bg-ink text-white" : "text-ink-soft"
                }`}
              >
                {v === "all" ? "All jobs" : "Missed"}
              </button>
            ))}
          </div>
        </div>
      )}

      {isParent && view === "missed" && (
        <MissedJobs jobs={jobs} members={members} jobsLoaded={loaded} />
      )}

      {view === "all" && adding && (
        <div className="pb-2">
          <AddJobForm
            householdId={household.id}
            members={members}
            onClose={() => setAdding(false)}
            onAdded={(job) => {
              addJob(job);
              setAdding(false);
            }}
          />
        </div>
      )}

      {view === "all" && loaded && jobs.length === 0 && !adding && (
        <EmptyState
          title="No jobs yet"
          body={
            isParent
              ? "Add the first chore and hand it to someone."
              : "Nothing here yet — a parent adds the jobs. Check back once they have."
          }
          action={
            isParent
              ? { label: "Add a job", onClick: () => setAdding(true) }
              : { href: "/", label: "Back to Today" }
          }
        />
      )}

      {view === "all" && (
        <div className="space-y-6 pt-2">
          {groups.map(({ member, jobs: memberJobs }) => (
            <section key={member?.id ?? "unassigned"}>
              <div className="flex items-center gap-2.5 px-5 pb-2">
                {member ? (
                  <Avatar name={member.name} color={member.color} size="sm" />
                ) : (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-line text-xs font-semibold text-ink-soft">
                    ?
                  </span>
                )}
                <h2 className="font-semibold">{member ? member.name : "Unassigned"}</h2>
                <span className="text-sm text-ink-faint">
                  {memberJobs.length} {memberJobs.length === 1 ? "job" : "jobs"}
                </span>
              </div>

              <ul className="space-y-2.5 px-5">
                {memberJobs.map((job) => (
                  <li key={job.id}>
                    <Card className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium">{job.title}</p>
                          {job.description && (
                            <p className="mt-0.5 text-sm text-ink-soft">
                              {job.description}
                            </p>
                          )}
                          <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm text-ink-soft">
                            <span className="rounded-md bg-canvas px-2 py-0.5">
                              {frequencyLabel(job)}
                            </span>
                            {job.category && (
                              <span className="rounded-md bg-canvas px-2 py-0.5">
                                {job.category}
                              </span>
                            )}
                            {formatTime(job.due_time) && (
                              <span className="rounded-md bg-canvas px-2 py-0.5">
                                by {formatTime(job.due_time)}
                              </span>
                            )}
                            {job.coin_value > 0 && (
                              <span className="rounded-md bg-canvas px-2 py-0.5 text-ink">
                                {job.coin_value} coins
                              </span>
                            )}
                          </p>
                          {job.reminder_times.length > 0 && (
                            <p className="mt-1.5 text-xs text-ink-faint">
                              Reminders:{" "}
                              {job.reminder_times
                                .map((t) => formatTime(t) ?? t)
                                .join(", ")}
                            </p>
                          )}
                        </div>
                        {isParent && (
                          <button
                            onClick={() => deleteJob(job.id)}
                            aria-label={`Delete ${job.title}`}
                            className="shrink-0 rounded-lg p-2 text-ink-faint transition-colors hover:text-red-600"
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path
                                d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m2 0v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>
                        )}
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
