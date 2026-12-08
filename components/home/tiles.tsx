"use client";

import { useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { describeWeather } from "@/lib/weather";
import { nextBinNight, binColor } from "@/lib/bins";
import { formatWatts } from "@/lib/solar";
import { todayISO, formatTime } from "@/lib/dates";
import { addDays } from "@/lib/rotation";
import { WEEKDAY_LONG, WEEKDAY_SHORT } from "@/lib/constants";
import { useCalendarEvents, usePets, useSolar, useWeather } from "@/lib/home-hooks";
import type { CalEvent } from "@/lib/calendar";
import type { Household, PetKind, Profile } from "@/lib/types";

/**
 * The Home hub's building blocks. Each tile works on a phone (normal size) and
 * on the kitchen iPad (`wall`, bigger and readable from across the room).
 */

export function Tile({
  title,
  wall,
  className = "",
  right,
  children,
}: {
  title: string;
  wall?: boolean;
  className?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`flex flex-col rounded-2xl border border-line bg-white shadow-card ${
        wall ? "p-5" : "p-4"
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          className={`font-semibold uppercase tracking-wide text-ink-faint ${
            wall ? "text-sm" : "text-xs"
          }`}
        >
          {title}
        </h2>
        {right}
      </div>
      <div className={`min-h-0 flex-1 ${wall ? "mt-3" : "mt-2"}`}>{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Weather
// ---------------------------------------------------------------------------

export function WeatherTile({ household, wall }: { household: Household; wall?: boolean }) {
  const { weather, error } = useWeather(
    household.location_lat,
    household.location_lon,
    household.timezone || "Australia/Sydney",
  );

  if (!weather) {
    return (
      <Tile title={`Weather · ${household.location_name}`} wall={wall}>
        <p className="text-ink-soft">{error ? "Weather isn't loading right now." : "Loading…"}</p>
      </Tile>
    );
  }

  const now = describeWeather(weather.now.code, weather.now.isDay);
  const today = weather.days[0];
  return (
    <Tile title={`Weather · ${household.location_name}`} wall={wall}>
      <div className="flex items-center gap-4">
        <span className={wall ? "text-6xl" : "text-4xl"} aria-hidden="true">
          {now.icon}
        </span>
        <div>
          <p className={`font-semibold tabular-nums ${wall ? "text-5xl" : "text-3xl"}`}>
            {weather.now.temp}°
          </p>
          <p className={`text-ink-soft ${wall ? "text-lg" : "text-sm"}`}>
            {now.label}
            {today && ` · ${today.max}° / ${today.min}°`}
            {today && today.rainChance >= 20 && ` · ${today.rainChance}% rain`}
          </p>
        </div>
      </div>
      <div className={`grid grid-cols-3 gap-2 ${wall ? "mt-4" : "mt-3"}`}>
        {weather.days.slice(1, 4).map((d) => {
          const w = describeWeather(d.code);
          const [y, m, dd] = d.dateISO.split("-").map(Number);
          return (
            <div key={d.dateISO} className="rounded-xl bg-canvas px-2 py-2 text-center">
              <p className={`text-ink-soft ${wall ? "text-base" : "text-xs"}`}>
                {WEEKDAY_SHORT[new Date(y, m - 1, dd).getDay()]}
              </p>
              <p className={wall ? "text-2xl" : "text-lg"} aria-hidden="true">
                {w.icon}
              </p>
              <p className={`tabular-nums ${wall ? "text-base" : "text-xs"}`}>
                {d.max}° <span className="text-ink-faint">{d.min}°</span>
              </p>
            </div>
          );
        })}
      </div>
    </Tile>
  );
}

// ---------------------------------------------------------------------------
// Bins
// ---------------------------------------------------------------------------

export function BinsTile({
  household,
  now,
  wall,
}: {
  household: Household;
  now: Date;
  wall?: boolean;
}) {
  const night = nextBinNight(household, now);
  const loud = night?.tonight && now.getHours() >= 16;

  return (
    <Tile
      title="Bins"
      wall={wall}
      className={loud ? "border-amber-300 bg-amber-50" : ""}
    >
      {!night ? (
        <p className="text-ink-soft">
          Not set up yet. A parent can add bin day in Home settings.
        </p>
      ) : (
        <>
          <p className={`font-semibold ${wall ? "text-2xl" : "text-lg"}`}>
            {night.tonight
              ? "Bins out tonight"
              : night.nightISO === addDays(todayISO(now), 1)
                ? "Bins out tomorrow night"
                : `Bins out ${WEEKDAY_LONG[dayOf(night.nightISO)]} night`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {night.bins.map((b) => (
              <span
                key={b}
                className={`inline-flex items-center gap-2 rounded-full bg-canvas px-3 py-1 font-medium ${
                  wall ? "text-lg" : "text-sm"
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: binColor(b) }}
                  aria-hidden="true"
                />
                {b}
              </span>
            ))}
            {night.altUnknown && (
              <span className={`text-ink-faint ${wall ? "text-base" : "text-sm"}`}>
                + {household.bin_alt_a} or {household.bin_alt_b}
              </span>
            )}
          </div>
        </>
      )}
    </Tile>
  );
}

// ---------------------------------------------------------------------------
// Dog
// ---------------------------------------------------------------------------

const DOG_JOBS: { kind: PetKind; label: string; icon: string }[] = [
  { kind: "fed_am", label: "Fed AM", icon: "🥣" },
  { kind: "fed_pm", label: "Fed PM", icon: "🍖" },
  { kind: "walked", label: "Walked", icon: "🦮" },
];

/**
 * Three buttons. On a phone a tap records it as you. On the kitchen iPad
 * (`askWho`) it asks who did it first.
 */
export function DogTile({
  household,
  members,
  now,
  wall,
  askWho,
}: {
  household: Household;
  members: Profile[];
  now: Date;
  wall?: boolean;
  askWho?: boolean;
}) {
  const today = todayISO(now);
  const { byKind, toggle } = usePets(household.id, today);
  const [picking, setPicking] = useState<PetKind | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const pmLate = !byKind.has("fed_pm") && now.getHours() >= 18;
  const name = household.pet_name || "the dog";
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? "someone";
  const timeOf = (iso: string) => {
    const d = new Date(iso);
    return formatTime(`${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`);
  };

  async function press(kind: PetKind, memberId?: string) {
    setMessage(null);
    if (askWho && !byKind.has(kind) && !memberId) {
      setPicking(kind);
      return;
    }
    setPicking(null);
    const err = await toggle(kind, memberId);
    if (err) setMessage(err);
  }

  return (
    <Tile
      title={`🐕 ${capitalise(name)}`}
      wall={wall}
      className={pmLate ? "border-amber-300 bg-amber-50" : ""}
    >
      <div className="grid grid-cols-3 gap-2">
        {DOG_JOBS.map(({ kind, label, icon }) => {
          const log = byKind.get(kind);
          return (
            <button
              key={kind}
              onClick={() => press(kind)}
              aria-pressed={Boolean(log)}
              className={`flex flex-col items-center justify-center rounded-xl border text-center transition-colors ${
                wall ? "min-h-[112px] px-2 py-3" : "min-h-[84px] px-1.5 py-2"
              } ${log ? "border-accent bg-accent-soft" : "border-line bg-white"}`}
            >
              <span className={wall ? "text-3xl" : "text-2xl"} aria-hidden="true">
                {log ? "✅" : icon}
              </span>
              <span className={`mt-1 font-semibold ${wall ? "text-lg" : "text-sm"}`}>
                {label}
              </span>
              <span className={`text-ink-soft ${wall ? "text-sm" : "text-xs"}`}>
                {log ? `${nameOf(log.done_by)} · ${timeOf(log.done_at)}` : "Not yet"}
              </span>
            </button>
          );
        })}
      </div>

      {pmLate && (
        <p className={`mt-2 font-medium text-amber-800 ${wall ? "text-base" : "text-sm"}`}>
          {capitalise(name)} hasn&rsquo;t had dinner yet.
        </p>
      )}
      {message && <p className="mt-2 text-sm text-red-600">{message}</p>}

      {picking && (
        <WhoDidIt
          title={`Who did ${DOG_JOBS.find((d) => d.kind === picking)?.label}?`}
          members={members}
          onPick={(id) => press(picking, id)}
          onClose={() => setPicking(null)}
        />
      )}
    </Tile>
  );
}

/** Big avatar buttons for the kitchen screen. */
export function WhoDidIt({
  title,
  members,
  onPick,
  onClose,
}: {
  title: string;
  members: Profile[];
  onPick: (memberId: string) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <h2 className="text-2xl font-semibold">{title}</h2>
        <div className="mt-5 grid grid-cols-3 gap-3">
          {members.map((m) => (
            <button
              key={m.id}
              onClick={() => onPick(m.id)}
              className="flex flex-col items-center gap-2 rounded-2xl border border-line py-5 text-lg font-semibold active:bg-canvas"
            >
              <Avatar name={m.name} color={m.color} size="lg" />
              {m.name}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="mt-5 w-full py-2 text-lg font-medium text-ink-soft">
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Solar
// ---------------------------------------------------------------------------

export function SolarTile({ household, wall }: { household: Household; wall?: boolean }) {
  const solar = useSolar();
  const threshold = household.solar_threshold_w || 1500;
  const spare = solar ? -solar.gridW : 0;
  const free = solar && spare >= threshold;

  return (
    <Tile
      title="☀️ Solar"
      wall={wall}
      className={free ? "border-accent bg-accent-soft" : ""}
      right={
        solar?.demo ? (
          <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-medium text-ink-faint">
            Demo numbers
          </span>
        ) : undefined
      }
    >
      {!solar ? (
        <p className="text-ink-soft">Loading…</p>
      ) : (
        <>
          {free ? (
            <p className={`font-semibold text-accent-ink ${wall ? "text-2xl" : "text-lg"}`}>
              Free power now: run the dishwasher, washing or pool heater
            </p>
          ) : (
            <p className={`font-semibold ${wall ? "text-2xl" : "text-lg"}`}>
              {solar.generatingW < 100
                ? "Panels are resting"
                : spare > 0
                  ? "A little spare power"
                  : "Using more than the panels make"}
            </p>
          )}
          <div className={`grid grid-cols-3 gap-2 ${wall ? "mt-4" : "mt-3"}`}>
            <Stat label="Panels" value={formatWatts(solar.generatingW)} wall={wall} />
            <Stat label="House" value={formatWatts(solar.usingW)} wall={wall} />
            <Stat
              label={solar.gridW < 0 ? "To grid" : "From grid"}
              value={formatWatts(solar.gridW)}
              wall={wall}
            />
          </div>
        </>
      )}
    </Tile>
  );
}

function Stat({ label, value, wall }: { label: string; value: string; wall?: boolean }) {
  return (
    <div className="rounded-xl bg-white/70 px-2 py-2 text-center">
      <p className={`text-ink-soft ${wall ? "text-sm" : "text-xs"}`}>{label}</p>
      <p className={`font-semibold tabular-nums ${wall ? "text-xl" : "text-base"}`}>{value}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

export function CalendarTile({
  days = 7,
  now,
  wall,
  isParent,
  className = "",
}: {
  days?: number;
  now: Date;
  wall?: boolean;
  isParent?: boolean;
  className?: string;
}) {
  const { events, errors, calendars, loaded } = useCalendarEvents(days);
  const today = todayISO(now);

  // Bucket by local day; an all-day event spanning days shows on each.
  const byDay = useMemo(() => {
    const out: { dateISO: string; events: CalEvent[] }[] = [];
    for (let i = 0; i < days; i += 1) {
      const d = addDays(today, i);
      const list = events
        .filter((e) =>
          e.allDay ? e.start <= d && e.end > d : todayISO(new Date(e.start)) === d,
        )
        .sort((a, b) =>
          a.allDay === b.allDay ? a.start.localeCompare(b.start) : a.allDay ? -1 : 1,
        );
      if (list.length > 0 || i === 0) out.push({ dateISO: d, events: list });
    }
    return out;
  }, [events, days, today]);

  const label = (iso: string) => {
    if (iso === today) return "Today";
    if (iso === addDays(today, 1)) return "Tomorrow";
    return WEEKDAY_LONG[dayOf(iso)];
  };

  return (
    <Tile title="📅 Coming up" wall={wall} className={className}>
      {loaded && calendars === 0 ? (
        <p className="text-ink-soft">
          {isParent
            ? "No calendar linked yet. Add your family's iCloud calendar in Home settings."
            : "No calendar linked yet. Ask a parent to add it."}
        </p>
      ) : (
        <div className={`space-y-3 overflow-y-auto ${wall ? "max-h-full" : ""}`}>
          {byDay.map(({ dateISO, events: list }) => (
            <div key={dateISO}>
              <p className={`font-semibold ${wall ? "text-lg" : "text-sm"}`}>{label(dateISO)}</p>
              {list.length === 0 ? (
                <p className={`text-ink-faint ${wall ? "text-base" : "text-sm"}`}>
                  {loaded ? "Nothing on" : "Loading…"}
                </p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {list.map((e) => (
                    <li key={e.id} className="flex items-baseline gap-2">
                      <span
                        className="mt-1 h-2.5 w-2.5 shrink-0 self-start rounded-full"
                        style={{ backgroundColor: e.color }}
                        aria-hidden="true"
                      />
                      <span
                        className={`w-[4.5rem] shrink-0 tabular-nums text-ink-soft ${
                          wall ? "text-base" : "text-sm"
                        }`}
                      >
                        {e.allDay ? "All day" : clock(e.start)}
                      </span>
                      <span className={`min-w-0 ${wall ? "text-lg" : "text-[15px]"}`}>
                        {e.title}
                        {e.location && (
                          <span className="text-ink-faint"> · {e.location}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {errors.map((err) => (
            <p key={err} className="text-sm text-amber-700">
              {err}
            </p>
          ))}
        </div>
      )}
    </Tile>
  );
}

// ---------------------------------------------------------------------------

function clock(iso: string): string {
  const d = new Date(iso);
  return (
    formatTime(`${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`)?.replace(":00", "") ??
    ""
  );
}

function dayOf(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
