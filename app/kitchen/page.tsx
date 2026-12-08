"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import {
  BinsTile,
  CalendarTile,
  DogTile,
  SolarTile,
  Tile,
  WeatherTile,
} from "@/components/home/tiles";
import { useDay, useDinner, useShopping, type DayJob } from "@/lib/hooks";
import { useNow, useWeather } from "@/lib/home-hooks";
import { describeWeather } from "@/lib/weather";
import { todayISO, formatTime } from "@/lib/dates";
import { WEEKDAY_LONG } from "@/lib/constants";
import type { Profile } from "@/lib/types";

/**
 * The kitchen iPad. Everything the house needs at a glance, readable from
 * across the room, updating live as people tick things off on their phones.
 * Between 10pm and 6am it dims to a clock; a tap wakes it for a minute.
 */
export default function KitchenPage() {
  const { profile, household, members, isKitchen } = useHousehold();
  const now = useNow(15_000);
  const today = todayISO(now);

  const { dayJobs, loaded, toggle } = useDay(household.id, profile.id, today);
  const { tonight } = useDinner(household.id);
  const { unchecked } = useShopping(household.id, profile.id);

  const [wokenAt, setWokenAt] = useState<number | null>(null);
  const hour = now.getHours();
  const night = (hour >= 22 || hour < 6) && !(wokenAt && Date.now() - wokenAt < 60_000);

  useWakeLock();
  useNightlyReload(now);

  const cook = tonight?.cook_id ? members.find((m) => m.id === tonight.cook_id) : null;

  if (night) {
    return <NightClock now={now} onWake={() => setWokenAt(Date.now())} />;
  }

  return (
    <div className="flex h-[100dvh] flex-col gap-4 overflow-hidden bg-canvas p-5">
      <TopBar now={now} name={household.name} showBack={!isKitchen} />

      <div className="grid min-h-0 flex-1 grid-cols-3 gap-4">
        {/* Left: what's on */}
        <div className="flex min-h-0 flex-col gap-4">
          <WeatherTile household={household} wall />
          <CalendarTile now={now} wall days={5} className="min-h-0 flex-1 overflow-hidden" />
        </div>

        {/* Middle: jobs */}
        <div className="flex min-h-0 flex-col gap-4">
          <JobsTile
            dayJobs={dayJobs}
            members={members}
            loaded={loaded}
            onToggle={toggle}
          />
          <div className="grid grid-cols-2 gap-4">
            <Tile title="🍽 Tonight" wall>
              <p className="text-xl font-semibold leading-snug">
                {tonight?.meal || "Not planned"}
              </p>
              <p className="text-base text-ink-soft">
                {cook ? `${cook.name} cooks` : "No cook yet"}
              </p>
            </Tile>
            <Tile title="🛒 Shopping" wall>
              <p className="text-3xl font-semibold tabular-nums">{unchecked.length}</p>
              <p className="text-base text-ink-soft">
                {unchecked.length === 1 ? "thing to get" : "things to get"}
              </p>
            </Tile>
          </div>
        </div>

        {/* Right: the house */}
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          <DogTile household={household} members={members} now={now} wall askWho />
          <BinsTile household={household} now={now} wall />
          <SolarTile household={household} wall />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function TopBar({ now, name, showBack }: { now: Date; name: string; showBack: boolean }) {
  const time = now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  const date = now.toLocaleDateString("en-AU", { day: "numeric", month: "long" });
  return (
    <header className="flex items-end justify-between">
      <div className="flex items-baseline gap-4">
        <span className="text-6xl font-semibold tabular-nums tracking-tight">{time}</span>
        <span className="text-2xl text-ink-soft">
          {WEEKDAY_LONG[now.getDay()]} {date}
        </span>
      </div>
      <div className="flex items-center gap-4">
        <span className="text-xl font-medium text-ink-faint">{name}</span>
        {showBack && (
          <Link
            href="/home"
            className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-soft"
          >
            Exit
          </Link>
        )}
      </div>
    </header>
  );
}

/** Each person's jobs for today, tickable, plus whose turn it is on shared jobs. */
function JobsTile({
  dayJobs,
  members,
  loaded,
  onToggle,
}: {
  dayJobs: DayJob[];
  members: Profile[];
  loaded: boolean;
  onToggle: (item: DayJob) => void;
}) {
  const turns = dayJobs.filter((d) => d.job.rotation.length > 0 && d.ownerId);
  const people = useMemo(
    () =>
      members
        .map((m) => ({ member: m, jobs: dayJobs.filter((d) => d.ownerId === m.id) }))
        .filter((p) => p.jobs.length > 0),
    [members, dayJobs],
  );
  const pool = dayJobs.filter((d) => !d.ownerId && !d.done);
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? "—";

  return (
    <Tile title="✅ Jobs today" wall className="min-h-0 flex-1 overflow-hidden">
      <div className="h-full space-y-3 overflow-y-auto pr-1">
        {turns.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {turns.map((d) => (
              <span
                key={d.job.id}
                className={`rounded-full px-4 py-1.5 text-lg font-semibold ${
                  d.done ? "bg-canvas text-ink-faint line-through" : "bg-accent-soft text-accent-ink"
                }`}
              >
                {d.job.title}: {nameOf(d.ownerId)}
              </span>
            ))}
          </div>
        )}

        {loaded && people.length === 0 && (
          <p className="text-lg text-ink-soft">No jobs on today.</p>
        )}

        {people.map(({ member, jobs }) => {
          const done = jobs.filter((j) => j.done).length;
          return (
            <div key={member.id}>
              <div className="flex items-center gap-3">
                <Avatar name={member.name} color={member.color} size="md" />
                <span className="flex-1 text-xl font-semibold">{member.name}</span>
                <span
                  className={`text-lg tabular-nums ${
                    done === jobs.length ? "font-semibold text-accent" : "text-ink-soft"
                  }`}
                >
                  {done}/{jobs.length}
                </span>
              </div>
              <ul className="mt-1.5 space-y-1.5 pl-12">
                {jobs.map((d) => (
                  <li key={d.job.id}>
                    <button
                      onClick={() => onToggle(d)}
                      aria-pressed={d.done}
                      className="flex w-full items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-left active:bg-canvas"
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2"
                        style={{
                          borderColor: d.done ? member.color : "#D3D7DD",
                          backgroundColor: d.done ? member.color : "transparent",
                        }}
                      >
                        {d.done && (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path
                              d="M5 12.5 10 17.5 19 7"
                              stroke="#fff"
                              strokeWidth="2.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                      <span
                        className={`min-w-0 flex-1 truncate text-lg ${
                          d.done ? "text-ink-faint line-through" : "font-medium"
                        }`}
                      >
                        {d.job.title}
                      </span>
                      {d.job.due_time && !d.done && (
                        <span className="shrink-0 text-base text-ink-soft">
                          by {formatTime(d.job.due_time)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        {pool.length > 0 && (
          <p className="text-base text-ink-soft">
            Up for grabs: {pool.map((d) => d.job.title).join(", ")}
          </p>
        )}
      </div>
    </Tile>
  );
}

/** Late at night: just the time and the weather, dim. Tap to wake. */
function NightClock({ now, onWake }: { now: Date; onWake: () => void }) {
  const { household } = useHousehold();
  const { weather } = useWeather(
    household.location_lat,
    household.location_lon,
    household.timezone || "Australia/Sydney",
  );
  const w = weather ? describeWeather(weather.now.code, weather.now.isDay) : null;
  return (
    <button
      onClick={onWake}
      className="flex h-[100dvh] w-full flex-col items-center justify-center bg-black text-neutral-400"
      aria-label="Wake the screen"
    >
      <span className="text-[9rem] font-light tabular-nums leading-none">
        {now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}
      </span>
      {weather && w && (
        <span className="mt-6 text-3xl">
          {w.icon} {weather.now.temp}° · tomorrow {weather.days[1]?.max}°
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------

/** Ask the browser to keep the screen on (where supported). */
function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<Sentinel> };
    };
    if (!nav.wakeLock) return;
    let sentinel: Sentinel | null = null;
    const request = () => {
      nav.wakeLock
        ?.request("screen")
        .then((s) => {
          sentinel = s;
        })
        .catch(() => {});
    };
    request();
    const onVisible = () => {
      if (document.visibilityState === "visible") request();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sentinel?.release().catch(() => {});
    };
  }, []);
}

/** Reload once around 3am so the wall screen picks up updates and stays fresh. */
function useNightlyReload(now: Date) {
  const started = useRef(Date.now());
  useEffect(() => {
    if (now.getHours() === 3 && now.getMinutes() < 2 && Date.now() - started.current > 3600_000) {
      window.location.reload();
    }
  }, [now]);
}
