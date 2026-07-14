"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { Card, EmptyState } from "@/components/ui";
import { useSupabase } from "@/lib/hooks";
import { isDueToday, todayISO, weekToDate, dayLabel } from "@/lib/dates";
import { effectiveOwnerId } from "@/lib/swaps";
import { useRealtime, type ChangePayload } from "@/lib/realtime";
import type { Job, JobLog, JobSwap, Profile } from "@/lib/types";

type Mode = "today" | "week";

interface MissedItem {
  job: Job;
  dateISO: string;
  /** Whoever owned it that day — a swapped job is missed by the kid who took it on. */
  owner: Profile;
}

export function MissedJobs({
  jobs,
  members,
  jobsLoaded,
}: {
  jobs: Job[];
  members: Profile[];
  jobsLoaded: boolean;
}) {
  const { household } = useHousehold();
  const supabase = useSupabase();
  const [mode, setMode] = useState<Mode>("today");
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [swaps, setSwaps] = useState<JobSwap[]>([]);
  const [loaded, setLoaded] = useState(false);

  const today = todayISO();
  const weekDates = useMemo(() => weekToDate(), []);
  const weekStartISO = weekDates.length ? todayISO(weekDates[0]) : today;

  // Every done/excused log from the start of the week to today, plus the swaps
  // that moved jobs between kids. Anything due with no done/excused row is missed.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [logsRes, swapsRes] = await Promise.all([
        supabase
          .from("job_logs")
          .select("job_id,due_date,status")
          .eq("household_id", household.id)
          .gte("due_date", weekStartISO)
          .lte("due_date", today)
          .in("status", ["done", "excused"]),
        supabase
          .from("job_swaps")
          .select("*")
          .eq("household_id", household.id)
          .eq("status", "accepted")
          .gte("due_date", weekStartISO)
          .lte("due_date", today),
      ]);
      if (cancelled) return;
      setResolved(
        new Set(
          (logsRes.data ?? []).map((l: Pick<JobLog, "job_id" | "due_date">) =>
            key(l.job_id, l.due_date),
          ),
        ),
      );
      setSwaps((swapsRes.data ?? []) as JobSwap[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, household.id, today, weekStartISO]);

  // Realtime: as jobs get ticked, excused or swapped, the missed list adjusts.
  useRealtime(
    `missed-${household.id}`,
    [
      {
        table: "job_logs",
        filter: `household_id=eq.${household.id}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") return; // no job_id on the old row
          const row = payload.new as JobLog;
          const k = key(row.job_id, row.due_date);
          setResolved((prev) => {
            const next = new Set(prev);
            if (row.status === "done" || row.status === "excused") next.add(k);
            else next.delete(k);
            return next;
          });
        },
      },
      {
        table: "job_swaps",
        filter: `household_id=eq.${household.id}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as JobSwap;
          setSwaps((prev) => {
            const rest = prev.filter((s) => s.id !== row.id);
            return row.status === "accepted" ? [...rest, row] : rest;
          });
        },
      },
    ],
    [household.id],
  );

  const ownerById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const missed = useMemo(() => {
    const dates = mode === "today" ? weekDates.slice(-1) : weekDates;
    const items: MissedItem[] = [];
    for (const date of dates) {
      const dISO = todayISO(date);
      for (const job of jobs) {
        // A job can't be missed before it existed.
        if (dISO < todayISO(new Date(job.created_at))) continue;
        if (!isDueToday(job, date)) continue;
        if (resolved.has(key(job.id, dISO))) continue;

        const ownerId = effectiveOwnerId(job, dISO, swaps);
        if (!ownerId) continue;
        const owner = ownerById.get(ownerId);
        if (!owner) continue;

        items.push({ job, dateISO: dISO, owner });
      }
    }
    return items;
  }, [mode, weekDates, jobs, ownerById, resolved, swaps]);

  const excuse = useCallback(
    async (item: MissedItem) => {
      const k = key(item.job.id, item.dateISO);
      setResolved((prev) => new Set(prev).add(k)); // optimistic
      const { error } = await supabase.rpc("excuse_job", {
        p_job_id: item.job.id,
        p_due_date: item.dateISO,
      });
      if (error) {
        setResolved((prev) => {
          const next = new Set(prev);
          next.delete(k);
          return next;
        });
      }
    },
    [supabase],
  );

  // Group missed items by owner, preserving member order.
  const groups = useMemo(() => {
    const byOwner = new Map<string, MissedItem[]>();
    for (const item of missed) {
      if (!byOwner.has(item.owner.id)) byOwner.set(item.owner.id, []);
      byOwner.get(item.owner.id)!.push(item);
    }
    return members
      .filter((m) => byOwner.has(m.id))
      .map((m) => ({ member: m, items: byOwner.get(m.id)! }));
  }, [missed, members]);

  const noun = mode === "today" ? "today" : "this week";
  const ready = loaded && jobsLoaded;

  return (
    <div>
      <div className="px-5 pb-1">
        <div className="flex rounded-xl border border-line bg-white p-1">
          {(["today", "week"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
                mode === m ? "bg-accent text-white" : "text-ink-soft"
              }`}
            >
              {m === "today" ? "Today" : "This week"}
            </button>
          ))}
        </div>
      </div>

      {ready && missed.length === 0 && (
        <EmptyState
          title={`Nothing missed ${noun}`}
          body="Everything due has been done. Pay it out when you're ready."
          action={{ href: "/payday", label: "Go to Payday" }}
        />
      )}

      <div className="space-y-6 pt-3">
        {groups.map(({ member, items }) => (
          <section key={member.id}>
            <div className="flex items-center gap-2.5 px-5 pb-2">
              <Avatar name={member.name} color={member.color} size="sm" />
              <h2 className="font-semibold">{member.name}</h2>
              <span className="text-sm text-ink-faint">
                {items.length} missed {noun}
              </span>
            </div>
            <ul className="space-y-2.5 px-5">
              {items.map((item) => {
                // If the job was swapped, say so — it isn't the owner's miss.
                const swapped = swaps.find(
                  (s) =>
                    s.job_id === item.job.id &&
                    s.due_date === item.dateISO &&
                    s.status === "accepted",
                );
                const from = swapped
                  ? members.find((m) => m.id === swapped.from_member)?.name
                  : null;
                return (
                  <li key={`${item.job.id}-${item.dateISO}`}>
                    <Card className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{item.job.title}</p>
                        <p className="mt-0.5 text-sm text-ink-soft">
                          {[
                            dayLabel(item.dateISO),
                            from ? `took this on from ${from}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <button
                        onClick={() => excuse(item)}
                        className="shrink-0 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-soft"
                      >
                        Excuse
                      </button>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function key(jobId: string, dueDate: string) {
  return `${jobId}|${dueDate}`;
}
