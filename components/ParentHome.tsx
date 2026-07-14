"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { Card } from "@/components/ui";
import { JobRow } from "@/components/JobRow";
import { PoolSection } from "@/components/PoolSection";
import { SettingsSheet } from "@/components/SettingsSheet";
import { greeting, todayISO, weekday, formatTime } from "@/lib/dates";
import { WEEKDAY_LONG } from "@/lib/constants";
import { useDay, useDinner, usePrivileges, useShopping, useSupabase } from "@/lib/hooks";
import { coinsLabel } from "@/lib/swaps";
import { fetchDoneUnpaid } from "@/lib/coins";

export function ParentHome() {
  const { profile, household, members } = useHousehold();
  const supabase = useSupabase();
  const today = todayISO();

  const { loaded, dayJobs, mine, pool, settledSwaps, toggle, claim } = useDay(
    household.id,
    profile.id,
    today,
  );
  const { privileges, pendingRequests, decide } = usePrivileges(household.id, profile.id);
  const { tonight } = useDinner(household.id);
  const { unchecked } = useShopping(household.id, profile.id);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingTotal, setPendingTotal] = useState(0);

  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? "someone";
  const titleOf = (jobId: string) => dayJobs.find((d) => d.job.id === jobId)?.job.title ?? "a job";

  const doneCount = dayJobs.filter((d) => d.done).length;
  useEffect(() => {
    let cancelled = false;
    fetchDoneUnpaid(supabase, household.id).then((lines) => {
      if (!cancelled) setPendingTotal(lines.reduce((s, l) => s + l.coinValue, 0));
    });
    return () => {
      cancelled = true;
    };
    // Re-check whenever a job gets ticked/unticked (which changes what's owed).
  }, [supabase, household.id, doneCount, settledSwaps.length]);

  // The house today: one row per person who actually has jobs on, in member order.
  const house = useMemo(() => {
    return members
      .map((m) => {
        const theirs = dayJobs.filter((d) => d.ownerId === m.id);
        return {
          member: m,
          total: theirs.length,
          done: theirs.filter((d) => d.done).length,
          titles: theirs.map((d) => d.job.title),
        };
      })
      .filter((row) => row.total > 0);
  }, [members, dayJobs]);

  // Not done = overdue only. Past its due time, or (no due time) end of day —
  // so at 7am, before anything is due, this stays empty.
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const overdue = useMemo(() => {
    return dayJobs
      .filter((d) => {
        // A job nobody owns (an unclaimed pool job) isn't anyone's miss.
        if (!d.ownerId || d.done || !d.job.due_time) return false;
        const [h, m] = d.job.due_time.split(":").map(Number);
        return nowMin > h * 60 + m;
      })
      .sort((a, b) => (a.job.due_time ?? "").localeCompare(b.job.due_time ?? ""));
  }, [dayJobs, nowMin]);

  const cook = tonight?.cook_id ? members.find((m) => m.id === tonight.cook_id) : null;

  return (
    <div>
      <header className="flex items-start justify-between px-5 pb-1 pt-7">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">
            {WEEKDAY_LONG[weekday()]}
          </div>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-tight">
            {greeting()}, {profile.name}
          </h1>
        </div>
        <button
          onClick={() => setSettingsOpen(true)}
          aria-label="Settings"
          className="mt-1 rounded-lg p-1.5 text-ink-faint"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M12 3.5v2M12 18.5v2M4.6 7.5l1.7 1M17.7 15.5l1.7 1M4.6 16.5l1.7-1M17.7 8.5l1.7-1"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>

      {/* 1 — Needs you: the only loud thing, and only when there's something */}
      <section className="mt-5 px-5">
        {pendingRequests.length === 0 ? (
          <p className="text-lg font-semibold text-ink">
            Needs you{" "}
            <span className="font-normal text-ink-faint">— nothing right now</span>
          </p>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-ink">Needs you</h2>
            <ul className="mt-2.5 space-y-2.5">
              {pendingRequests.map((req) => {
                const priv = privileges.find((p) => p.id === req.privilege_id);
                const who = members.find((m) => m.id === req.member_id);
                return (
                  <li key={req.id}>
                    <Card className="p-4">
                      <div className="flex items-center gap-3">
                        {who && <Avatar name={who.name} color={who.color} size="sm" />}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{priv?.title ?? "Privilege"}</p>
                          <p className="text-sm text-ink-soft">
                            {who?.name ?? "Someone"} wants to spend {priv?.cost ?? 0} coins
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 flex gap-2.5">
                        <button
                          onClick={() => decide(req.id, false)}
                          className="flex-1 rounded-xl border border-line py-2.5 text-sm font-semibold text-ink-soft"
                        >
                          Decline
                        </button>
                        <button
                          onClick={() => decide(req.id, true)}
                          className="flex-1 rounded-xl bg-ink py-2.5 text-sm font-semibold text-white"
                        >
                          Approve
                        </button>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* Yours — a parent's own jobs, same tick-list the kids get */}
      {mine.length > 0 && (
        <section className="mt-7 px-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Yours</h2>
          <ul className="mt-2 space-y-2.5">
            {mine.map((item) => (
              <JobRow
                key={item.job.id}
                item={item}
                members={members}
                color={profile.color}
                canOffer={false}
                onToggle={() => toggle(item)}
                onOffer={() => {}}
                nameOf={nameOf}
              />
            ))}
          </ul>
        </section>
      )}

      {/* 2 — The house today */}
      <section className="mt-7 px-5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
          The house today
        </h2>
        {loaded && house.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">No jobs on today.</p>
        ) : (
          <div className="mt-1">
            {house.map((row) => {
              const allDone = row.done === row.total;
              return (
                <div
                  key={row.member.id}
                  className="flex items-center gap-3 border-b border-line py-3 last:border-0"
                >
                  <Avatar name={row.member.name} color={row.member.color} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{row.member.name}</div>
                    <div className="truncate text-[13px] text-ink-soft">
                      {row.titles.join(", ")}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    {allDone && (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 12.5 10 17.5 19 7"
                          stroke="#0D9488"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    <span>
                      <span
                        className={`text-xl font-semibold ${allDone ? "text-accent" : "text-ink"}`}
                      >
                        {row.done}
                      </span>
                      <span className={`text-[13px] ${allDone ? "text-accent" : "text-ink-faint"}`}>
                        {" "}
                        of {row.total}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Up for grabs — the pool, claimable by anyone (hidden when empty) */}
      <div className="mt-2">
        <PoolSection pool={pool} onClaim={claim} />
      </div>

      {/* 3 — Not done (overdue only) */}
      <section className="mt-7 px-5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Not done</h2>
        {overdue.length === 0 ? (
          <p className="mt-1.5 text-sm text-ink-faint">Nothing overdue.</p>
        ) : (
          <div className="mt-1.5">
            {overdue.map((d) => (
              <div key={d.job.id} className="py-[5px] text-[15px] text-ink">
                {d.job.title}{" "}
                <span className="text-ink-soft">
                  — {nameOf(d.ownerId)} — due {formatTime(d.job.due_time)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4 — Tonight (context, kept small) */}
      <section className="mt-7 px-5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Tonight</h2>
        <Link href="/dinner" className="mt-1.5 block text-[15px] text-ink">
          {tonight?.meal ?? "Dinner not planned"}
          <span className="text-ink-soft">{cook ? ` · ${cook.name} cooks` : ""}</span>
        </Link>
        <Link href="/shopping" className="mt-0.5 block text-[15px] text-ink-soft">
          Shopping · {unchecked.length === 0 ? "nothing needed" : `${unchecked.length} things`}
        </Link>
      </section>

      {/* 5 — Quiet stuff: know it, don't act on it */}
      <section className="mt-7 border-t border-line px-5 pt-4">
        {settledSwaps.map((s) => (
          <div key={s.id} className="py-[3px] text-[13px] text-ink-faint">
            {nameOf(s.from_member)}&rsquo;s {titleOf(s.job_id)} → {nameOf(s.to_member)}
            {s.coins > 0 ? ` · ${coinsLabel(s.coins)}` : ""}
          </div>
        ))}
        {pendingTotal > 0 ? (
          <Link href="/payday" className="block py-[3px] text-[13px] text-ink-faint">
            {pendingTotal} coins pending payment
          </Link>
        ) : (
          settledSwaps.length === 0 && (
            <div className="py-[3px] text-[13px] text-ink-faint">All caught up.</div>
          )
        )}
        <Link
          href="/week"
          className="mt-1 block py-[3px] text-[13px] font-medium text-ink-soft"
        >
          This week&rsquo;s summary →
        </Link>
      </section>

      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
