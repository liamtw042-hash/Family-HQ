"use client";

import { useEffect, useMemo, useState } from "react";
import { useHousehold } from "@/components/household-context";
import { useSupabase } from "@/lib/hooks";
import { Avatar } from "@/components/Avatar";
import { PageHeader, SectionLabel } from "@/components/ui";
import { weekBounds, defaultWeekOffset, todayISO } from "@/lib/dates";
import { fetchWeekSummary, type WeekLine, type WeekPerson, type WeekSummary } from "@/lib/week";

function fmtRange(startISO: string, endISO: string): string {
  const f = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-AU", {
      day: "numeric",
      month: "short",
    });
  };
  return `${f(startISO)} – ${f(endISO)}`;
}

export default function WeekPage() {
  const { household, members } = useHousehold();
  const supabase = useSupabase();
  const today = todayISO();
  const [offset, setOffset] = useState<0 | -1>(() => defaultWeekOffset());
  const [summary, setSummary] = useState<WeekSummary | null>(null);
  const [loaded, setLoaded] = useState(false);

  const [startISO, endISO] = useMemo(() => weekBounds(offset), [offset]);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    fetchWeekSummary(supabase, household.id, members, startISO, endISO, today).then((s) => {
      if (cancelled) return;
      setSummary(s);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, household.id, startISO, endISO, today]);

  const people = summary?.people ?? [];

  return (
    <div>
      <PageHeader
        title={offset === 0 ? "This week" : "Last week"}
        subtitle={fmtRange(startISO, endISO)}
      />

      <div className="px-5 pb-1">
        <div className="flex rounded-xl border border-line bg-white p-1">
          {([0, -1] as const).map((o) => (
            <button
              key={o}
              onClick={() => setOffset(o)}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
                offset === o ? "bg-ink text-white" : "text-ink-soft"
              }`}
            >
              {o === 0 ? "This week" : "Last week"}
            </button>
          ))}
        </div>
      </div>

      {!loaded ? (
        <p className="px-5 pt-6 text-ink-soft">Loading…</p>
      ) : (
        <>
          <SectionLabel>Done</SectionLabel>
          <div className="px-5">
            {people.map((p) => (
              <PersonLines key={p.member.id} person={p} lines={p.done} empty="none" />
            ))}
          </div>

          <SectionLabel>Missed</SectionLabel>
          <div className="px-5">
            {people.map((p) => (
              <PersonLines
                key={p.member.id}
                person={p}
                lines={p.missed}
                empty="none"
                footer={
                  p.excused.length > 0
                    ? `Excused: ${p.excused.map((e) => `${e.title} (${e.day})`).join(", ")}`
                    : undefined
                }
              />
            ))}
          </div>

          <SectionLabel>Swaps</SectionLabel>
          <ListOrNone items={summary?.swaps ?? []} none="No swaps this week." />

          <SectionLabel>Claimed</SectionLabel>
          <ListOrNone items={summary?.claims ?? []} none="Nothing claimed from the pool." />

          <SectionLabel>Coins</SectionLabel>
          <div className="px-5 pb-6">
            {people.map((p) => (
              <div
                key={p.member.id}
                className="flex items-center gap-3 border-b border-line py-2.5 last:border-0"
              >
                <Avatar name={p.member.name} color={p.member.color} size="sm" />
                <span className="flex-1 font-medium">{p.member.name}</span>
                <span className="flex items-baseline gap-3 tabular-nums text-sm">
                  <span className="text-ink-soft">+{p.earned}</span>
                  <span className="text-ink-soft">−{p.spent}</span>
                  <span className="font-semibold">{p.balance}</span>
                </span>
              </div>
            ))}
            <p className="mt-2 text-xs text-ink-faint">Earned · spent · balance</p>
          </div>
        </>
      )}
    </div>
  );
}

function PersonLines({
  person,
  lines,
  empty,
  footer,
}: {
  person: WeekPerson;
  lines: WeekLine[];
  empty: string;
  footer?: string;
}) {
  return (
    <div className="border-b border-line py-2.5 last:border-0">
      <div className="flex items-center gap-3">
        <Avatar name={person.member.name} color={person.member.color} size="sm" />
        <span className="flex-1 font-medium">{person.member.name}</span>
        <span className="tabular-nums text-ink-soft">{lines.length || empty}</span>
      </div>
      {lines.length > 0 && (
        <ul className="mt-1.5 pl-11 text-sm text-ink-soft">
          {lines.map((l, i) => (
            <li key={i} className="truncate">
              {l.title} <span className="text-ink-faint">· {l.day}</span>
            </li>
          ))}
        </ul>
      )}
      {footer && <p className="mt-1 pl-11 text-sm text-ink-faint">{footer}</p>}
    </div>
  );
}

function ListOrNone({ items, none }: { items: string[]; none: string }) {
  if (items.length === 0) {
    return <p className="px-5 py-2 text-sm text-ink-faint">{none}</p>;
  }
  return (
    <ul className="space-y-1 px-5 py-1">
      {items.map((t, i) => (
        <li key={i} className="text-sm text-ink-soft">
          {t}
        </li>
      ))}
    </ul>
  );
}
