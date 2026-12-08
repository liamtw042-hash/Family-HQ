import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { feedUrl, parseFeed, sortEvents, type CalEvent } from "@/lib/calendar";

export const dynamic = "force-dynamic";

/**
 * GET /api/calendar?days=7
 *
 * Reads the household's shared calendar links (RLS limits this to the signed-in
 * member's own household), fetches each feed, expands repeating events and
 * returns plain events. Feeds are cached for 10 minutes so a wall iPad that
 * refreshes all day doesn't hammer iCloud.
 */
export async function GET(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const days = Math.min(31, Math.max(1, Number(new URL(request.url).searchParams.get("days")) || 7));

  const [{ data: calendars }, { data: profile }] = await Promise.all([
    supabase.from("household_calendars").select("id, name, color, url"),
    supabase.from("profiles").select("household_id").eq("id", user.id).maybeSingle(),
  ]);

  let tz = "Australia/Sydney";
  if (profile?.household_id) {
    const { data: hh } = await supabase
      .from("households")
      .select("timezone")
      .eq("id", profile.household_id)
      .maybeSingle();
    if (hh?.timezone) tz = hh.timezone;
  }

  // From the start of today (household time) for `days` days.
  const now = new Date();
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now); // YYYY-MM-DD
  const rangeStart = new Date(`${todayParts}T00:00:00Z`);
  rangeStart.setUTCHours(rangeStart.getUTCHours() - 14); // cover any AU offset
  const rangeEnd = new Date(rangeStart.getTime() + (days + 1) * 86_400_000);

  const events: CalEvent[] = [];
  const errors: string[] = [];

  await Promise.all(
    (calendars ?? []).map(async (cal) => {
      const url = feedUrl(cal.url);
      if (!url) {
        errors.push(`${cal.name}: that link doesn't look right.`);
        return;
      }
      try {
        const res = await fetch(url, {
          next: { revalidate: 600 },
          headers: { Accept: "text/calendar" },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          errors.push(`${cal.name}: the calendar said ${res.status}.`);
          return;
        }
        const text = await res.text();
        events.push(
          ...parseFeed(text, { id: cal.id, name: cal.name, color: cal.color }, rangeStart, rangeEnd, tz),
        );
      } catch {
        errors.push(`${cal.name}: couldn't read it right now.`);
      }
    }),
  );

  return NextResponse.json({
    timezone: tz,
    calendars: (calendars ?? []).length,
    events: sortEvents(events),
    errors,
  });
}
