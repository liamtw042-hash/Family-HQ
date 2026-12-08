import ICAL from "ical.js";

/**
 * Reading shared calendars (an iCloud "Public Calendar" link, or Google's
 * "secret address in iCal format"). Server-side only: the route handler in
 * app/api/calendar fetches the feeds and hands the app plain events.
 */

export interface CalEvent {
  /** Stable per occurrence, so React keys don't jump around. */
  id: string;
  calendarId: string;
  calendarName: string;
  color: string;
  title: string;
  location: string | null;
  allDay: boolean;
  /** All-day: YYYY-MM-DD. Timed: an ISO instant (UTC). */
  start: string;
  /** All-day: the day AFTER the last day (exclusive). Timed: an ISO instant. */
  end: string;
}

export interface CalSource {
  id: string;
  name: string;
  color: string;
}

/** webcal:// → https://, and refuse anything that isn't a public https address. */
export function feedUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcals?:\/\//i, "https://"));
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.includes(":")
  ) {
    return null;
  }
  return url;
}

/**
 * Every event (recurring ones expanded) that overlaps [rangeStart, rangeEnd).
 * `tz` is the household's timezone, used for "floating" times that carry none.
 */
export function parseFeed(
  text: string,
  source: CalSource,
  rangeStart: Date,
  rangeEnd: Date,
  tz: string,
): CalEvent[] {
  const root = new ICAL.Component(ICAL.parse(text));

  // Feeds carry their own timezone definitions; register them so local times
  // convert to the right instant.
  for (const vtz of root.getAllSubcomponents("vtimezone")) {
    const tzid = vtz.getFirstPropertyValue("tzid");
    if (tzid && !ICAL.TimezoneService.has(String(tzid))) {
      ICAL.TimezoneService.register(vtz);
    }
  }

  // Split masters from their edited occurrences (RECURRENCE-ID), then relate them.
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const vevent of root.getAllSubcomponents("vevent")) {
    const event = new ICAL.Event(vevent);
    if (event.isRecurrenceException()) exceptions.push(event);
    else masters.set(event.uid, event);
  }
  for (const ex of exceptions) {
    const master = masters.get(ex.uid);
    if (master) master.relateException(ex);
  }

  const out: CalEvent[] = [];
  const startMs = rangeStart.getTime();
  const endMs = rangeEnd.getTime();

  const push = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    if (cancelled(item)) return;
    const allDay = start.isDate;
    const s = allDay ? dateStr(start) : instant(start, tz);
    // A missing end means "same as start" (timed) or "one day" (all day).
    let e: string;
    if (allDay) {
      e = end && end.compare(start) > 0 ? dateStr(end) : nextDay(dateStr(start));
    } else {
      e = end ? instant(end, tz) : s;
    }
    const sMs = allDay ? Date.parse(`${s}T00:00:00Z`) - 14 * 3600_000 : Date.parse(s);
    const eMs = allDay ? Date.parse(`${e}T00:00:00Z`) + 14 * 3600_000 : Date.parse(e);
    if (eMs <= startMs || sMs >= endMs) return; // outside the window (all-day: generous)
    out.push({
      id: `${source.id}:${item.uid}:${s}`,
      calendarId: source.id,
      calendarName: source.name,
      color: source.color,
      title: item.summary || "Busy",
      location: item.location || null,
      allDay,
      start: s,
      end: e,
    });
  };

  for (const event of masters.values()) {
    if (!event.isRecurring()) {
      push(event, event.startDate, event.endDate);
      continue;
    }
    const it = event.iterator();
    for (let i = 0; i < 2000; i += 1) {
      const next = it.next();
      if (!next) break;
      const details = event.getOccurrenceDetails(next);
      const occStart = details.startDate;
      const occMs = occStart.isDate
        ? Date.parse(`${dateStr(occStart)}T00:00:00Z`) - 14 * 3600_000
        : Date.parse(instant(occStart, tz));
      if (occMs >= endMs) break;
      push(details.item, details.startDate, details.endDate);
    }
  }

  return out;
}

/** Sort all-day first within a day, then by start time. */
export function sortEvents(events: CalEvent[]): CalEvent[] {
  return events.slice().sort((a, b) => {
    const ak = a.allDay ? `${a.start}T00` : a.start;
    const bk = b.allDay ? `${b.start}T00` : b.start;
    return ak.localeCompare(bk) || a.title.localeCompare(b.title);
  });
}

// ---------------------------------------------------------------------------

function cancelled(item: ICAL.Event): boolean {
  const status = item.component.getFirstPropertyValue("status");
  return typeof status === "string" && status.toUpperCase() === "CANCELLED";
}

function dateStr(t: ICAL.Time): string {
  return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
}

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** The UTC instant for an ICAL time. Floating times are read in `tz`. */
function instant(t: ICAL.Time, tz: string): string {
  const zone = t.zone?.tzid;
  if (zone && zone !== "floating") {
    return t.toJSDate().toISOString();
  }
  return wallTimeToUtc(t.year, t.month, t.day, t.hour, t.minute, t.second, tz).toISOString();
}

/** A wall-clock time in an IANA zone → the real instant (handles DST). */
function wallTimeToUtc(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
  tz: string,
): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const offset = (ms: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(new Date(ms))
        .map((p) => [p.type, p.value]),
    ) as Record<string, string>;
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      parts.hour === "24" ? 0 : Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    return asUtc - ms;
  };
  const first = guess - offset(guess);
  return new Date(guess - offset(first));
}
