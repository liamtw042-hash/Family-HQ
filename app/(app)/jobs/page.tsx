"use client";

import { useEffect, useMemo, useState } from "react";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { PageHeader, EmptyState, Card } from "@/components/ui";
import { AddJobForm } from "@/components/AddJobForm";
import { MissedJobs } from "@/components/MissedJobs";
import { TurnSheet } from "@/components/TurnSheet";
import { useDay, useJobs } from "@/lib/hooks";
import { frequencyLabel, formatTime, todayISO, dayLabel } from "@/lib/dates";
import { upcomingTurns, addDays } from "@/lib/rotation";
import type { Job, Profile } from "@/lib/types";

type View = "all" | "missed";

export default function JobsPage() {
  const { profile, household, members, isParent, refreshMembers } = useHousehold();
  const { jobs, loaded, addJob, deleteJob } = useJobs(household.id);
  const today = todayISO();
  const { dayJobs, setTurn } = useDay(household.id, profile.id, today);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<View>("all");
  const [changing, setChanging] = useState<Job | null>(null);

  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? "someone";
  const todayOwner = (jobId: string) => dayJobs.find((d) => d.job.id === jobId)?.ownerId ?? null;

  // Pick up anyone who joined since this device last loaded, so the "who does
  // it?" list is current before a parent assigns a job.
  useEffect(() => {
    refreshMembers();
  }, [refreshMembers]);

  // Taking turns first, then each person's own jobs in member order, then the pool.
  const groups = useMemo(() => {
    const turns = jobs.filter((j) => j.rotation.length > 0);
    const byOwner = new Map<string | null, Job[]>();
    for (const job of jobs) {
      if (job.rotation.length > 0) continue;
      const key = job.owner_id;
      if (!byOwner.has(key)) byOwner.set(key, []);
      byOwner.get(key)!.push(job);
    }
    const ordered: { key: string; label: string; member: Profile | null; jobs: Job[] }[] = [];
    if (turns.length > 0) {
      ordered.push({ key: "turns", label: "Taking turns", member: null, jobs: turns });
    }
    for (const m of members) {
      if (byOwner.has(m.id)) {
        ordered.push({ key: m.id, label: m.name, member: m, jobs: byOwner.get(m.id)! });
      }
    }
    if (byOwner.has(null)) {
      ordered.push({ key: "pool", label: "Up for grabs", member: null, jobs: byOwner.get(null)! });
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
          {groups.map(({ key, label, member, jobs: memberJobs }) => (
            <section key={key}>
              <div className="flex items-center gap-2.5 px-5 pb-2">
                {member ? (
                  <Avatar name={member.name} color={member.color} size="sm" />
                ) : (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-line text-xs font-semibold text-ink-soft">
                    {key === "turns" ? "↻" : "?"}
                  </span>
                )}
                <h2 className="font-semibold">{label}</h2>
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
                          </p>
                          {job.rotation.length > 0 && (
                            <TurnLine
                              job={job}
                              today={today}
                              todayOwnerId={todayOwner(job.id)}
                              nameOf={nameOf}
                              onChange={isParent ? () => setChanging(job) : undefined}
                            />
                          )}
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

      {changing && (
        <TurnSheet
          job={changing}
          currentId={todayOwner(changing.id)}
          members={members}
          onPick={(memberId) => setTurn(changing.id, memberId)}
          onClose={() => setChanging(null)}
        />
      )}
    </div>
  );
}

/** "Liam → Ethan → Anna", whose turn it is today, and who's next. */
function TurnLine({
  job,
  today,
  todayOwnerId,
  nameOf,
  onChange,
}: {
  job: Job;
  today: string;
  todayOwnerId: string | null;
  nameOf: (id: string | null) => string;
  onChange?: () => void;
}) {
  // Weekly turns: who's on next week. Otherwise: who's on the next time it's due.
  const weekly = job.rotation_every === "week";
  const [y, m, d] = today.split("-").map(Number);
  const nextMonday = addDays(today, 7 - ((new Date(y, m - 1, d).getDay() + 6) % 7));
  const next = upcomingTurns(job, weekly ? nextMonday : addDays(today, 1), 1)[0];
  return (
    <div className="mt-2 rounded-xl bg-canvas px-3 py-2.5 text-sm">
      <p className="text-ink-soft">
        {job.rotation.map((id) => nameOf(id)).join(" → ")}
        <span className="text-ink-faint">
          {" "}
          · swaps {job.rotation_every === "week" ? "every week" : "each time"}
        </span>
      </p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p>
          {todayOwnerId ? (
            <>
              Today: <span className="font-semibold">{nameOf(todayOwnerId)}</span>
            </>
          ) : (
            <span className="text-ink-soft">Not on today</span>
          )}
          {next && (
            <span className="text-ink-soft">
              {" "}
              · {weekly ? "Next week" : "Next"}: {nameOf(next.memberId)}
              {weekly ? "" : ` (${dayLabel(next.dateISO)})`}
            </span>
          )}
        </p>
        {onChange && todayOwnerId && (
          <button onClick={onChange} className="shrink-0 text-sm font-semibold text-ink">
            Change
          </button>
        )}
      </div>
    </div>
  );
}
