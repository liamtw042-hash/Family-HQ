import type { Frequency } from "./types";
import { FREQUENCIES, WEEKDAY_SHORT, WEEKDAY_LONG } from "./constants";

/** Local calendar date as YYYY-MM-DD (not UTC — the household lives in one place). */
export function todayISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Day of week, 0 = Sunday .. 6 = Saturday. */
export function weekday(date: Date = new Date()): number {
  return date.getDay();
}

/**
 * The one rule for "is this job due today", used everywhere:
 *  - daily      -> always
 *  - weekdays   -> Mon–Fri
 *  - weekends   -> Sat/Sun
 *  - custom     -> days[] contains today's weekday
 */
export function isDueToday(
  job: { frequency: Frequency; days: number[] | null },
  date: Date = new Date(),
): boolean {
  const wd = date.getDay();
  switch (job.frequency) {
    case "daily":
      return true;
    case "weekdays":
      return wd >= 1 && wd <= 5;
    case "weekends":
      return wd === 0 || wd === 6;
    case "custom":
      return (job.days ?? []).includes(wd);
    default:
      return false;
  }
}

/** Plain-English repeat pattern for a job. */
export function frequencyLabel(job: {
  frequency: Frequency;
  days: number[] | null;
}): string {
  if (job.frequency === "custom") {
    const days = (job.days ?? []).slice().sort((a, b) => a - b);
    if (days.length === 0) return "No days set";
    if (days.length === 7) return "Every day";
    return days.map((d) => WEEKDAY_SHORT[d]).join(", ");
  }
  return FREQUENCIES.find((f) => f.value === job.frequency)?.label ?? "";
}

/** "8:00 am" from a "08:00[:00]" time string. */
export function formatTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const [hStr, mStr] = time.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const period = h < 12 ? "am" : "pm";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

/** Midnight-local Monday that starts the week containing `date`. */
export function weekStart(date: Date = new Date()): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysSinceMonday = (d.getDay() + 6) % 7; // Sun=6, Mon=0 .. Sat=5
  d.setDate(d.getDate() - daysSinceMonday);
  return d;
}

/** Every date from the start of this week through today, inclusive. */
export function weekToDate(date: Date = new Date()): Date[] {
  const start = weekStart(date);
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const out: Date[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    out.push(new Date(d));
  }
  return out;
}

/** "Today", else the long weekday name — for labelling a missed job's day. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  if (iso === todayISO(now)) return "Today";
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (iso === todayISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) {
    return "Yesterday";
  }
  return WEEKDAY_LONG[date.getDay()];
}

/** Short date-time for a ledger row, e.g. "Mon 14 Jul, 8:03 am". */
export function formatStamp(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return `${day}, ${formatTime(
    `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
  )}`;
}

/** [Monday, Sunday] ISO dates for the week `offset` weeks from the current one. */
export function weekBounds(offset: number, now: Date = new Date()): [string, string] {
  const monday = weekStart(now);
  monday.setDate(monday.getDate() + offset * 7);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  return [todayISO(monday), todayISO(sunday)];
}

/**
 * Which week to show by default. On Sunday the week finishes today, so show it
 * (offset 0) — this is exactly the week the Sunday-evening summary push opens.
 * Monday–Saturday, show the week that just went (offset -1), since the current
 * one has barely started. A toggle always overrides this.
 */
export function defaultWeekOffset(now: Date = new Date()): 0 | -1 {
  return now.getDay() === 0 ? 0 : -1;
}

/** The weekday name for an ISO date, plainly — "Monday", not "Today". */
export function weekdayName(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return WEEKDAY_LONG[new Date(y, m - 1, d).getDay()];
}

/** Every ISO date from start to end inclusive (empty if end is before start). */
export function datesBetween(startISO: string, endISO: string): string[] {
  const [ys, ms, ds] = startISO.split("-").map(Number);
  const [ye, me, de] = endISO.split("-").map(Number);
  const out: string[] = [];
  const d = new Date(ys, ms - 1, ds);
  const end = new Date(ye, me - 1, de);
  while (d <= end) {
    out.push(todayISO(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** Time-of-day greeting. */
export function greeting(date: Date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
