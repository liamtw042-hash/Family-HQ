"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { Card, SectionLabel, EmptyState } from "@/components/ui";
import { JobRow } from "@/components/JobRow";
import { PoolSection } from "@/components/PoolSection";
import { NotificationSettings } from "@/components/NotificationSettings";
import { SwapSheet } from "@/components/SwapSheet";
import { greeting, todayISO, weekday } from "@/lib/dates";
import { WEEKDAY_LONG } from "@/lib/constants";
import { useCoins, useDay, useDinner, useShopping } from "@/lib/hooks";
import { coinsLabel } from "@/lib/swaps";
import type { Job } from "@/lib/types";

export function KidToday() {
  const { profile, household, members, signOut } = useHousehold();
  const today = todayISO();

  const {
    loaded,
    dayJobs,
    mine,
    pool,
    offersToMe,
    offersFromMe,
    settledSwaps,
    toggle,
    offerSwap,
    decideSwap,
    claim,
  } = useDay(household.id, profile.id, today);
  const { balance, pendingCoins } = useCoins(household.id, profile.id);
  const { tonight } = useDinner(household.id);
  const { unchecked } = useShopping(household.id, profile.id);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [swapping, setSwapping] = useState<Job | null>(null);

  const nameOf = useMemo(
    () => (id: string | null) => members.find((m) => m.id === id)?.name ?? "someone",
    [members],
  );
  const titleOf = useMemo(
    () => (jobId: string) => dayJobs.find((d) => d.job.id === jobId)?.job.title ?? "a job",
    [dayJobs],
  );

  const remaining = mine.filter((d) => !d.done).length;

  const others = useMemo(
    () => members.filter((m) => m.id !== profile.id && m.role === "child"),
    [members, profile.id],
  );

  const cook = tonight?.cook_id ? members.find((m) => m.id === tonight.cook_id) : null;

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
                      className="flex-1 rounded-xl bg-ink py-2.5 text-sm font-semibold text-white"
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

      <SectionLabel>Your jobs</SectionLabel>
      {loaded && mine.length === 0 ? (
        <EmptyState
          title="Nothing on your list"
          body="No jobs are assigned to you today. Take a look at what the family has on."
          action={{ href: "/jobs", label: "See the jobs" }}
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
                item.job.owner_id === profile.id && !item.swap && !item.done && others.length > 0
              }
              onToggle={() => toggle(item)}
              onOffer={() => setSwapping(item.job)}
              nameOf={nameOf}
            />
          ))}
        </ul>
      )}

      <PoolSection pool={pool} onClaim={claim} />

      {(settledSwaps.length > 0 || offersFromMe.length > 0) && (
        <>
          <SectionLabel>Swaps today</SectionLabel>
          <Card className="mx-5 divide-y divide-line">
            {settledSwaps
              .filter((s) => s.from_member === profile.id || s.to_member === profile.id)
              .map((s) => (
                <SwapLine
                  key={s.id}
                  text={`${nameOf(s.from_member)}'s ${titleOf(s.job_id)} → ${nameOf(
                    s.to_member,
                  )}${s.coins > 0 ? ` (${coinsLabel(s.coins)})` : ""}`}
                />
              ))}
            {offersFromMe.map((s) => (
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

      <SectionLabel>Tonight &amp; the trolley</SectionLabel>
      <div className="grid grid-cols-2 gap-3 px-5">
        <Link href="/dinner" className="rounded-2xl border border-line bg-white p-4 shadow-card">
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
        <Link href="/shopping" className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Shopping</p>
          <p className="mt-2 text-2xl font-semibold">{unchecked.length}</p>
          <p className="mt-1 text-sm text-ink-soft">
            {unchecked.length === 1 ? "thing to get" : "things to get"}
          </p>
        </Link>
      </div>

      <div className="space-y-2.5 px-5 pt-3">
        <Link
          href="/week"
          className="block w-full rounded-xl border border-line bg-white py-3 text-center font-medium text-ink-soft"
        >
          This week&rsquo;s summary
        </Link>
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

      {settingsOpen && <NotificationSettings onClose={() => setSettingsOpen(false)} />}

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

function SwapLine({ text }: { text: string }) {
  return <p className="px-4 py-3 text-sm text-ink-soft">{text}</p>;
}
