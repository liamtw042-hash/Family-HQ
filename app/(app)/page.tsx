"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { Card, SectionLabel, EmptyState } from "@/components/ui";
import { NotificationSettings } from "@/components/NotificationSettings";
import { SwapSheet } from "@/components/SwapSheet";
import { greeting, todayISO, weekday, formatTime } from "@/lib/dates";
import { WEEKDAY_LONG } from "@/lib/constants";
import { useCoins, useDay, useDinner, usePrivileges, useShopping, type DayJob } from "@/lib/hooks";
import { tickedByName, coinsLabel } from "@/lib/swaps";
import type { Job, JobSwap, Profile } from "@/lib/types";

export default function TodayPage() {
  const { profile, household, members, isParent, signOut } = useHousehold();
  const today = todayISO();

  const {
    loaded,
    dayJobs,
    mine,
    offersToMe,
    offersFromMe,
    settledSwaps,
    toggle,
    offerSwap,
    decideSwap,
  } = useDay(household.id, profile.id, today);
  const { balance, pendingCoins } = useCoins(household.id, profile.id);
  const { privileges, pendingRequests, decide } = usePrivileges(household.id, profile.id);
  const { tonight } = useDinner(household.id);
  const { unchecked } = useShopping(household.id, profile.id);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [swapping, setSwapping] = useState<Job | null>(null);

  const nameOf = useMemo(
    () => (id: string | null) =>
      members.find((m) => m.id === id)?.name ?? "someone",
    [members],
  );
  const titleOf = useMemo(
    () => (jobId: string) =>
      dayJobs.find((d) => d.job.id === jobId)?.job.title ?? "a job",
    [dayJobs],
  );

  // The list and the count come off the same array — the summary can't say
  // you're finished while an unticked job is sitting under it.
  const remaining = mine.filter((d) => !d.done).length;

  // Who you can hand a job to: the other kids. Coins are a kid-to-kid thing, and
  // Payday only pays kids, so a job must never end up owned by a parent.
  const others = useMemo(
    () => members.filter((m) => m.id !== profile.id && m.role === "child"),
    [members, profile.id],
  );

  // What moved today. Parents see the lot; a kid sees the ones they're in.
  const swapLines = useMemo(() => {
    const accepted = isParent
      ? settledSwaps
      : settledSwaps.filter(
          (s) => s.from_member === profile.id || s.to_member === profile.id,
        );
    const waiting = isParent
      ? dayJobs.flatMap((d) => (d.offer ? [d.offer] : []))
      : offersFromMe;
    return { accepted, waiting };
  }, [isParent, settledSwaps, dayJobs, offersFromMe, profile.id]);

  const cook = tonight?.cook_id
    ? members.find((m) => m.id === tonight.cook_id)
    : null;

  return (
    <div>
      <header className="px-5 pb-1 pt-7">
        <h1 className="text-[26px] font-semibold tracking-tight">
          {greeting()}, {profile.name}
        </h1>
        <p className="mt-0.5 text-ink-soft">
          {!loaded
            ? " "
            : mine.length === 0
              ? "Nothing on your list today."
              : remaining === 0
                ? "Everything on your list is done."
                : `${remaining} ${remaining === 1 ? "job" : "jobs"} left today.`}
        </p>
      </header>

      {/* Kid: coin balance + what's earned but not paid yet */}
      {!isParent && (
        <Link href="/coins" className="mt-3 block px-5">
          <Card className="px-5 py-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-ink-soft">Your coins</span>
              <span className="text-2xl font-semibold tabular-nums">
                {balance}
                <span className="ml-1.5 text-base font-normal text-ink-soft">coins</span>
              </span>
            </div>
            {pendingCoins > 0 && (
              <p className="mt-1 text-sm text-ink-soft">
                {pendingCoins} coins pending — not paid yet
              </p>
            )}
          </Card>
        </Link>
      )}

      {/* Offers waiting on you */}
      {offersToMe.length > 0 && (
        <>
          <SectionLabel>Offers for you</SectionLabel>
          <ul className="space-y-2.5 px-5">
            {offersToMe.map((offer) => (
              <li key={offer.id}>
                <Card className="p-4">
                  <p className="font-medium">
                    {offer.coins > 0
                      ? `${nameOf(offer.from_member)} will pay you ${coinsLabel(
                          offer.coins,
                        )} to do ${titleOf(offer.job_id)}.`
                      : `${nameOf(offer.from_member)} has asked you to do ${titleOf(
                          offer.job_id,
                        )}.`}
                  </p>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    Today only. The job stays theirs from tomorrow.
                  </p>
                  <div className="mt-3 flex gap-2.5">
                    <button
                      onClick={() => decideSwap(offer.id, false)}
                      className="flex-1 rounded-xl border border-line py-2.5 text-sm font-semibold text-ink-soft"
                    >
                      Decline
                    </button>
                    <button
                      onClick={() => decideSwap(offer.id, true)}
                      className="flex-1 rounded-xl bg-accent py-2.5 text-sm font-semibold text-white"
                    >
                      Accept
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Parent: privilege requests waiting on a decision */}
      {isParent && pendingRequests.length > 0 && (
        <>
          <SectionLabel>Requests to approve</SectionLabel>
          <ul className="space-y-2.5 px-5">
            {pendingRequests.map((req) => {
              const priv = privileges.find((p) => p.id === req.privilege_id);
              const who = members.find((m) => m.id === req.member_id);
              return (
                <li key={req.id}>
                  <Card className="p-4">
                    <div className="flex items-center gap-3">
                      {who && <Avatar name={who.name} color={who.color} size="sm" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {priv?.title ?? "Privilege"}
                        </p>
                        <p className="text-sm text-ink-soft">
                          {who?.name ?? "Someone"} · {priv?.cost ?? 0} coins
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
                        className="flex-1 rounded-xl bg-accent py-2.5 text-sm font-semibold text-white"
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

      {/* Your jobs — the ones that are yours *today*, swaps included */}
      <SectionLabel>Your jobs</SectionLabel>
      {loaded && mine.length === 0 ? (
        <EmptyState
          title="Nothing on your list"
          body={
            isParent
              ? "No jobs are assigned to you today. Add one, or hand one out."
              : "No jobs are assigned to you today. Take a look at what the family has on."
          }
          action={{ href: "/jobs", label: isParent ? "Manage jobs" : "See the jobs" }}
        />
      ) : (
        <ul className="space-y-2.5 px-5">
          {mine.map((item) => (
            <JobRow
              key={item.job.id}
              item={item}
              members={members}
              color={profile.color}
              canOffer={
                item.job.owner_id === profile.id &&
                !item.swap &&
                !item.done &&
                others.length > 0
              }
              onToggle={() => toggle(item)}
              onOffer={() => setSwapping(item.job)}
              nameOf={nameOf}
            />
          ))}
        </ul>
      )}

      {/* What moved today. Quiet, factual, no approval needed. */}
      {(swapLines.accepted.length > 0 || swapLines.waiting.length > 0) && (
        <>
          <SectionLabel>Swaps today</SectionLabel>
          <Card className="mx-5 divide-y divide-line">
            {swapLines.accepted.map((s) => (
              <SwapLine
                key={s.id}
                text={`${nameOf(s.from_member)}'s ${titleOf(s.job_id)} → ${nameOf(
                  s.to_member,
                )}${s.coins > 0 ? ` (${coinsLabel(s.coins)})` : ""}`}
              />
            ))}
            {swapLines.waiting.map((s: JobSwap) => (
              <SwapLine
                key={s.id}
                text={`${nameOf(s.from_member)}'s ${titleOf(s.job_id)} → ${nameOf(
                  s.to_member,
                )}${s.coins > 0 ? ` (${coinsLabel(s.coins)})` : ""} · waiting`}
              />
            ))}
          </Card>
        </>
      )}

      {/* Tiles */}
      <SectionLabel>Tonight &amp; the trolley</SectionLabel>
      <div className="grid grid-cols-2 gap-3 px-5">
        <Link
          href="/dinner"
          className="rounded-2xl border border-line bg-white p-4 shadow-card"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
            {WEEKDAY_LONG[weekday()]} dinner
          </p>
          <p className="mt-2 font-semibold leading-snug">
            {tonight?.meal ? tonight.meal : "Not planned"}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {cook ? `${cook.name} cooks` : "No cook yet"}
          </p>
        </Link>
        <Link
          href="/shopping"
          className="rounded-2xl border border-line bg-white p-4 shadow-card"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
            Shopping
          </p>
          <p className="mt-2 text-2xl font-semibold">{unchecked.length}</p>
          <p className="mt-1 text-sm text-ink-soft">
            {unchecked.length === 1 ? "thing to get" : "things to get"}
          </p>
        </Link>
      </div>

      {/* Parents: everyone's progress, by who owns the job today */}
      {isParent && (
        <>
          <SectionLabel>How the family&rsquo;s going</SectionLabel>
          <Card className="mx-5 divide-y divide-line">
            {members.map((m) => {
              const theirs = dayJobs.filter((d) => d.ownerId === m.id);
              const done = theirs.filter((d) => d.done).length;
              return (
                <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={m.name} color={m.color} size="sm" />
                  <span className="flex-1 font-medium">{m.name}</span>
                  <span className="text-sm text-ink-soft">
                    {theirs.length === 0
                      ? "No jobs today"
                      : `${done}/${theirs.length} done`}
                  </span>
                </div>
              );
            })}
          </Card>

          <SectionLabel>Your family</SectionLabel>
          <Card className="mx-5 mb-2 px-4 py-4">
            <p className="text-sm text-ink-soft">Invite code</p>
            <p className="mt-1 select-all text-2xl font-semibold tracking-[0.25em]">
              {household.join_code}
            </p>
            <p className="mt-1 text-sm text-ink-soft">
              Share this so others can join {household.name}.
            </p>
          </Card>
        </>
      )}

      <div className="space-y-2.5 px-5 pt-3">
        <button
          onClick={() => setSettingsOpen(true)}
          className="w-full rounded-xl border border-line bg-white py-3 font-medium text-ink-soft"
        >
          Notifications
        </button>
        <button
          onClick={signOut}
          className="w-full rounded-xl border border-line bg-white py-3 font-medium text-ink-soft"
        >
          Sign out
        </button>
      </div>

      {settingsOpen && (
        <NotificationSettings onClose={() => setSettingsOpen(false)} />
      )}

      {swapping && (
        <SwapSheet
          job={swapping}
          candidates={others}
          balance={balance}
          onOffer={(toMember, coins) => offerSwap(swapping.id, toMember, coins)}
          onClose={() => setSwapping(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function JobRow({
  item,
  members,
  color,
  canOffer,
  onToggle,
  onOffer,
  nameOf,
}: {
  item: DayJob;
  members: Profile[];
  color: string;
  canOffer: boolean;
  onToggle: () => void;
  onOffer: () => void;
  nameOf: (id: string | null) => string;
}) {
  const { job, log, done, swap, offer } = item;
  const due = formatTime(job.due_time);
  // Whoever ticked it, when it wasn't the person it belonged to today.
  const ticker = tickedByName(log, item.ownerId, members);

  return (
    <li>
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
        <button
          onClick={onToggle}
          aria-pressed={done}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
        >
          <Check done={done} color={color} />
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate font-medium ${
                done ? "text-ink-faint line-through" : "text-ink"
              }`}
            >
              {job.title}
            </span>
            {(due || job.category) && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                {[job.category, due && `by ${due}`].filter(Boolean).join(" · ")}
              </span>
            )}
            {swap && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                Doing this for {nameOf(swap.from_member)}
                {swap.coins > 0 ? ` · ${coinsLabel(swap.coins)}` : ""}
              </span>
            )}
            {offer && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                Offered to {nameOf(offer.to_member)}
                {offer.coins > 0 ? ` · ${coinsLabel(offer.coins)}` : ""} · waiting
              </span>
            )}
            {ticker && (
              <span className="mt-0.5 block truncate text-sm font-medium text-accent-ink">
                Ticked by {ticker}
              </span>
            )}
          </span>
        </button>

        {canOffer && (
          <button
            onClick={onOffer}
            className="shrink-0 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-soft"
          >
            {offer ? "Re-offer" : "Offer to swap"}
          </button>
        )}
      </div>
    </li>
  );
}

function SwapLine({ text }: { text: string }) {
  return <p className="px-4 py-3 text-sm text-ink-soft">{text}</p>;
}

function Check({ done, color }: { done: boolean; color: string }) {
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
      style={{
        borderColor: done ? color : "#D3D7DD",
        backgroundColor: done ? color : "transparent",
      }}
    >
      {done && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M5 12.5 10 17.5 19 7"
            stroke="#fff"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}
