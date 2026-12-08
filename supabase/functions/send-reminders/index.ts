// Family HQ — reminder sender. Invoked every 5 minutes by cron.
//
// Rules (load-bearing):
//   • Kids get pinged about their own jobs that are due now and not done.
//   • Parents are NEVER reminded to remind kids. Their only push is a single
//     daily wrap-up, at a time they choose, listing what wasn't done.
//
// Deploy:  supabase functions deploy send-reminders --no-verify-jwt
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (see README).
//          SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@family.local";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

type Frequency = "daily" | "weekdays" | "weekends" | "custom";

interface Job {
  id: string;
  title: string;
  owner_id: string | null;
  frequency: Frequency;
  days: number[] | null;
  due_time: string | null;
  reminder_times: string[] | null;
  rotation: string[] | null;
  rotation_every: "due" | "week" | null;
  rotation_start: string | null;
  created_at: string;
}

interface Sub {
  id: string;
  member_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface Member {
  id: string;
  name: string;
  role: "parent" | "child";
  wrap_time: string | null;
}

function isDue(job: Job, weekday: number): boolean {
  switch (job.frequency) {
    case "daily":
      return true;
    case "weekdays":
      return weekday >= 1 && weekday <= 5;
    case "weekends":
      return weekday === 0 || weekday === 6;
    case "custom":
      return (job.days ?? []).includes(weekday);
    default:
      return false;
  }
}

// Whose turn a rotating job is on a date. Mirrors rotation_owner() in the
// database and rotationOwnerId() in lib/rotation.ts.
function dayNum(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}
function weekdayOfDayNum(n: number): number {
  return new Date(n * 86_400_000).getUTCDay();
}
function rotationOwner(job: Job, dateISO: string): string | null {
  const people = job.rotation ?? [];
  if (people.length === 0) return null;
  const start = dayNum(job.rotation_start ?? job.created_at.slice(0, 10));
  const day = dayNum(dateISO);
  let steps = 0;
  if (job.rotation_every === "week") {
    const monday = (n: number) => n - ((weekdayOfDayNum(n) + 6) % 7);
    steps = Math.round((monday(day) - monday(start)) / 7);
  } else {
    const [from, to, sign] = day >= start ? [start, day, 1] : [day, start, -1];
    for (let n = from; n < to; n += 1) if (isDue(job, weekdayOfDayNum(n))) steps += sign;
  }
  const n = people.length;
  return people[((steps % n) + n) % n];
}

function ownerOf(job: Job, dateISO: string): string | null {
  return rotationOwner(job, dateISO) ?? job.owner_id;
}

// Round a "HH:MM[:SS]" wall time down to the current 5-minute slot.
function slotOf(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const sm = Math.floor((m || 0) / 5) * 5;
  return `${String(h).padStart(2, "0")}:${String(sm).padStart(2, "0")}`;
}

function prettyTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const period = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}${period}` : `${h12}${period}`;
}

function nowInTz(tz: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(new Date()).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const hour = parts.hour === "24" ? 0 : Number(parts.hour);
  const slot = slotOf(`${hour}:${parts.minute}`);
  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    slot,
    hour,
    weekday: weekdayMap[parts.weekday] ?? 0,
    dateISO: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

// deno-lint-ignore no-explicit-any
async function send(supabase: any, sub: Sub, title: string, body: string, url = "/") {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({ title, body, url }),
    );
    return 1;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      // The subscription is dead; drop it so we stop trying.
      await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    }
    return 0;
  }
}

// deno-lint-ignore no-explicit-any
async function processHousehold(
  supabase: any,
  householdId: string,
  tz: string,
  summaryPushedOn: string | null,
) {
  const { slot, hour, weekday, dateISO } = nowInTz(tz);

  const [profilesRes, jobsRes, logsRes, subsRes] = await Promise.all([
    supabase.from("profiles").select("id, name, role, wrap_time").eq("household_id", householdId),
    supabase
      .from("jobs")
      .select(
        "id, title, owner_id, frequency, days, due_time, reminder_times, rotation, rotation_every, rotation_start, created_at",
      )
      .eq("household_id", householdId)
      .eq("active", true),
    supabase.from("job_logs").select("job_id, status").eq("household_id", householdId).eq("due_date", dateISO),
    supabase.from("push_subscriptions").select("id, member_id, endpoint, p256dh, auth").eq("household_id", householdId),
  ]);

  const members = new Map<string, Member>((profilesRes.data ?? []).map((m: Member) => [m.id, m]));
  const jobs: Job[] = jobsRes.data ?? [];
  const doneJobIds = new Set<string>(
    (logsRes.data ?? [])
      .filter((l: { status: string }) => l.status === "done")
      .map((l: { job_id: string }) => l.job_id),
  );
  const subsByMember = new Map<string, Sub[]>();
  for (const s of (subsRes.data ?? []) as Sub[]) {
    if (!subsByMember.has(s.member_id)) subsByMember.set(s.member_id, []);
    subsByMember.get(s.member_id)!.push(s);
  }

  let sent = 0;

  // --- Kid reminders --------------------------------------------------------
  for (const job of jobs) {
    const ownerId = ownerOf(job, dateISO);
    if (!ownerId) continue;
    const owner = members.get(ownerId);
    if (!owner || owner.role !== "child") continue; // parents are never reminded
    if (!isDue(job, weekday)) continue;
    if (!(job.reminder_times ?? []).some((t) => slotOf(t) === slot)) continue;
    if (doneJobIds.has(job.id)) continue;

    const body = job.due_time ? `Due ${prettyTime(job.due_time)}` : "Due today";
    for (const sub of subsByMember.get(owner.id) ?? []) {
      sent += await send(supabase, sub, job.title, body);
    }
  }

  // --- Parent daily wrap-up (their one and only notification) ---------------
  for (const member of members.values()) {
    if (member.role !== "parent" || !member.wrap_time) continue;
    if (slotOf(member.wrap_time) !== slot) continue;
    const subs = subsByMember.get(member.id) ?? [];
    if (subs.length === 0) continue;

    const undone = jobs.filter(
      (j) => ownerOf(j, dateISO) && isDue(j, weekday) && !doneJobIds.has(j.id),
    );
    const body = undone.length
      ? `Not done: ${undone
          .map((j) => `${j.title} (${members.get(ownerOf(j, dateISO)!)?.name ?? "—"})`)
          .join(", ")}`
      : "Everything got done today.";
    for (const sub of subs) {
      sent += await send(supabase, sub, "Today's wrap-up", body);
    }
  }

  // --- Weekly summary: once, Sunday evening, to everyone with reminders on ---
  const SUMMARY_HOUR = 18;
  if (weekday === 0 && hour >= SUMMARY_HOUR && summaryPushedOn !== dateISO) {
    for (const subs of subsByMember.values()) {
      for (const sub of subs) {
        sent += await send(
          supabase,
          sub,
          "This week's summary",
          "This week's summary is ready.",
          "/week",
        );
      }
    }
    // Stamp it whether or not anyone's subscribed, so it can't fire again today.
    await supabase
      .from("households")
      .update({ summary_pushed_on: dateISO })
      .eq("id", householdId);
  }

  return sent;
}

Deno.serve(async (req) => {
  if (CRON_SECRET) {
    const auth = req.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${CRON_SECRET}`) {
      return new Response("forbidden", { status: 403 });
    }
  }
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    return new Response("VAPID keys not set", { status: 500 });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const { data: households } = await supabase
    .from("households")
    .select("id, timezone, summary_pushed_on");

  let sent = 0;
  for (const hh of (households ?? []) as {
    id: string;
    timezone: string | null;
    summary_pushed_on: string | null;
  }[]) {
    sent += await processHousehold(
      supabase,
      hh.id,
      hh.timezone || "Australia/Sydney",
      hh.summary_pushed_on,
    );
  }

  return Response.json({ ok: true, sent });
});
