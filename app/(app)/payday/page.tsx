"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { PageHeader, Card, EmptyState } from "@/components/ui";
import { inputClass } from "@/components/AuthShell";
import { useSupabase, usePayLines } from "@/lib/hooks";
import { todayISO, weekToDate, dayLabel } from "@/lib/dates";
import type { PayLine } from "@/lib/coins";
import type { Profile } from "@/lib/types";

type Mode = "week" | "day";

export default function PaydayPage() {
  const { household, members, isParent } = useHousehold();
  const supabase = useSupabase();
  const [mode, setMode] = useState<Mode>("week");
  const [day, setDay] = useState(todayISO());
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [paying, setPaying] = useState<string | null>(null);

  const [startISO, endISO] = useMemo(() => {
    if (mode === "day") return [day, day];
    const dates = weekToDate();
    return [todayISO(dates[0]), todayISO()];
  }, [mode, day]);

  const { lines, loaded, reload, drop } = usePayLines(household.id, startISO, endISO);

  // Default every line to the job's full worth; the parent can dial it down.
  useEffect(() => {
    setAmounts(Object.fromEntries(lines.map((l) => [l.logId, String(l.coinValue)])));
  }, [lines]);

  const memberName = useCallback(
    (id: string | null) => members.find((m) => m.id === id)?.name ?? "someone",
    [members],
  );

  // Group by whoever actually owned the job that day — swaps included.
  const groups = useMemo(() => {
    const byOwner = new Map<string, PayLine[]>();
    for (const line of lines) {
      if (!byOwner.has(line.ownerId)) byOwner.set(line.ownerId, []);
      byOwner.get(line.ownerId)!.push(line);
    }
    return members
      .filter((m) => m.role === "child" && byOwner.has(m.id))
      .map((m) => ({ member: m, lines: byOwner.get(m.id)! }));
  }, [lines, members]);

  const amountFor = useCallback(
    (line: PayLine) => {
      const raw = amounts[line.logId];
      const n = Math.floor(Number(raw));
      if (Number.isNaN(n) || n < 0) return 0;
      return Math.min(n, line.coinValue); // never pay more than the job's worth
    },
    [amounts],
  );

  async function pay(member: Profile, memberLines: PayLine[]) {
    setPaying(member.id);
    const logIds = memberLines.map((l) => l.logId);
    const amts = memberLines.map((l) => amountFor(l));
    drop(logIds); // optimistic

    const { error } = await supabase.rpc("pay_member", {
      p_member_id: member.id,
      p_log_ids: logIds,
      p_amounts: amts,
    });

    if (error) reload();
    setPaying(null);
  }

  if (!isParent) {
    return (
      <div>
        <PageHeader title="Payday" />
        <EmptyState
          title="Parents only"
          body="Payday is where a parent reviews the week and awards coins."
          action={{ href: "/", label: "Back to Today" }}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Payday"
        subtitle="Review what got done, then pay."
        action={
          <Link
            href="/coins"
            className="mt-1 shrink-0 text-sm font-semibold text-accent"
          >
            Coins
          </Link>
        }
      />

      <div className="px-5 pb-1">
        <div className="flex rounded-xl border border-line bg-white p-1">
          {(["week", "day"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
                mode === m ? "bg-accent text-white" : "text-ink-soft"
              }`}
            >
              {m === "week" ? "This week" : "A day"}
            </button>
          ))}
        </div>
        {mode === "day" && (
          <input
            type="date"
            value={day}
            max={todayISO()}
            onChange={(e) => setDay(e.target.value)}
            className={`${inputClass} mt-2`}
            aria-label="Day to review"
          />
        )}
      </div>

      {loaded && groups.length === 0 && (
        <EmptyState
          title="Nothing to pay"
          body="No completed, unpaid jobs in this period. Check what's still outstanding on the jobs list."
          action={{ href: "/jobs", label: "See what's missed" }}
        />
      )}

      <div className="space-y-6 pt-3">
        {groups.map(({ member, lines: memberLines }) => {
          const total = memberLines.reduce((s, l) => s + amountFor(l), 0);
          return (
            <section key={member.id}>
              <div className="flex items-center gap-2.5 px-5 pb-2">
                <Avatar name={member.name} color={member.color} size="sm" />
                <h2 className="flex-1 font-semibold">{member.name}</h2>
                <span className="text-sm text-ink-soft">{total} coins</span>
              </div>

              <Card className="mx-5 divide-y divide-line">
                {memberLines.map((line) => {
                  // Whose job it was on the roster, and who actually ticked it.
                  const notes = [
                    `${dayLabel(line.dueDate)} · worth ${line.coinValue}`,
                    line.swappedFrom
                      ? `swapped from ${memberName(line.swappedFrom)}`
                      : null,
                    line.completedBy && line.completedBy !== line.ownerId
                      ? `ticked by ${memberName(line.completedBy)}`
                      : null,
                  ].filter(Boolean);
                  return (
                    <div key={line.logId} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{line.title}</p>
                        <p className="text-sm text-ink-soft">{notes.join(" · ")}</p>
                      </div>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={line.coinValue}
                        value={amounts[line.logId] ?? ""}
                        onChange={(e) =>
                          setAmounts((prev) => ({
                            ...prev,
                            [line.logId]: e.target.value,
                          }))
                        }
                        aria-label={`Coins to pay for ${line.title}`}
                        className="w-16 rounded-lg border border-line bg-white py-2 text-center tabular-nums"
                      />
                    </div>
                  );
                })}
              </Card>

              <div className="px-5 pt-3">
                <button
                  onClick={() => pay(member, memberLines)}
                  disabled={paying === member.id}
                  className="w-full rounded-xl bg-accent py-3 font-semibold text-white disabled:opacity-50"
                >
                  {paying === member.id
                    ? "Paying…"
                    : `Pay ${member.name} ${total} coins`}
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
