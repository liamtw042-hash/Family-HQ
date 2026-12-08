"use client";

/**
 * Hooks for the Home hub: the dog, calendars, weather and solar. Same pattern
 * as lib/hooks.ts — each hook loads its slice, keeps it live, and hands back
 * the actions that change it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSupabase } from "@/lib/hooks";
import { useRealtime, upsertById, newId, type ChangePayload } from "@/lib/realtime";
import { fetchWeather, type Weather } from "@/lib/weather";
import { solarProvider, type SolarNow } from "@/lib/solar";
import type { CalEvent } from "@/lib/calendar";
import type { HouseholdCalendar, PetKind, PetLog } from "@/lib/types";

let seq = 0;
function useChannel(base: string) {
  const ref = useRef<string>();
  if (!ref.current) ref.current = `${base}-home-${(seq += 1)}`;
  return ref.current;
}

/** The current time, ticking every `everyMs`. Drives clocks and day rollovers. */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

// ---------------------------------------------------------------------------
// Dog
// ---------------------------------------------------------------------------

export function usePets(householdId: string, dateISO: string) {
  const supabase = useSupabase();
  const [logs, setLogs] = useState<PetLog[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannel(`pets-${householdId}`);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("pet_logs")
      .select("*")
      .eq("household_id", householdId)
      .eq("log_date", dateISO);
    setLogs((data ?? []) as PetLog[]);
    setLoaded(true);
  }, [supabase, householdId, dateISO]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(
    channel,
    [
      {
        table: "pet_logs",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setLogs((prev) => prev.filter((l) => l.id !== oldId));
            return;
          }
          const row = payload.new as PetLog;
          if (row.log_date !== dateISO) return;
          setLogs((prev) => upsertById(prev.filter((l) => l.kind !== row.kind), row));
        },
      },
    ],
    [householdId, dateISO],
  );

  const byKind = useMemo(() => {
    const map = new Map<PetKind, PetLog>();
    for (const l of logs) map.set(l.kind, l);
    return map;
  }, [logs]);

  /**
   * Record (or, within 2 minutes, undo) a dog job. `memberId` is who did it;
   * leave it out to mean "me". Returns an error message, or null.
   */
  const toggle = useCallback(
    async (kind: PetKind, memberId?: string): Promise<string | null> => {
      const previous = logs;
      const existing = byKind.get(kind);
      if (existing) {
        setLogs((prev) => prev.filter((l) => l.kind !== kind));
      } else {
        setLogs((prev) => [
          ...prev,
          {
            id: newId(),
            household_id: householdId,
            log_date: dateISO,
            kind,
            done_by: memberId ?? null,
            done_at: new Date().toISOString(),
          },
        ]);
      }
      const { error } = await supabase.rpc("toggle_pet", {
        p_kind: kind,
        p_member: memberId ?? null,
      });
      if (error) {
        setLogs(previous);
        return error.message;
      }
      // Pick up the real row (with its real id and who did it).
      load();
      return null;
    },
    [supabase, householdId, dateISO, logs, byKind, load],
  );

  return { logs, byKind, loaded, toggle };
}

// ---------------------------------------------------------------------------
// Calendars
// ---------------------------------------------------------------------------

/** The household's calendar links (parents manage these in Home settings). */
export function useCalendarLinks(householdId: string) {
  const supabase = useSupabase();
  const [links, setLinks] = useState<HouseholdCalendar[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("household_calendars")
      .select("*")
      .eq("household_id", householdId)
      .order("created_at", { ascending: true });
    setLinks((data ?? []) as HouseholdCalendar[]);
    setLoaded(true);
  }, [supabase, householdId]);

  useEffect(() => {
    load();
  }, [load]);

  const add = useCallback(
    async (name: string, url: string, color: string): Promise<string | null> => {
      const { error } = await supabase
        .from("household_calendars")
        .insert({ household_id: householdId, name, url, color });
      if (error) return error.message;
      await load();
      return null;
    },
    [supabase, householdId, load],
  );

  const remove = useCallback(
    async (id: string) => {
      setLinks((prev) => prev.filter((l) => l.id !== id));
      const { error } = await supabase.from("household_calendars").delete().eq("id", id);
      if (error) load();
    },
    [supabase, load],
  );

  return { links, loaded, add, remove, reload: load };
}

/** Upcoming events from every linked calendar, refreshed every 10 minutes. */
export function useCalendarEvents(days = 7) {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [count, setCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/calendar?days=${days}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as {
        events: CalEvent[];
        errors: string[];
        calendars: number;
      };
      setEvents(json.events);
      setErrors(json.errors);
      setCount(json.calendars);
    } catch {
      setErrors(["Couldn't load the calendar right now."]);
    } finally {
      setLoaded(true);
    }
  }, [days]);

  useEffect(() => {
    load();
    const t = setInterval(load, 10 * 60_000);
    return () => clearInterval(t);
  }, [load]);

  return { events, errors, calendars: count, loaded, reload: load };
}

// ---------------------------------------------------------------------------
// Weather and solar
// ---------------------------------------------------------------------------

export function useWeather(lat: number, lon: number, tz: string) {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetchWeather(lat, lon, tz)
        .then((w) => {
          if (!cancelled) {
            setWeather(w);
            setError(false);
          }
        })
        .catch(() => {
          if (!cancelled) setError(true);
        });
    load();
    const t = setInterval(load, 20 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [lat, lon, tz]);

  return { weather, error };
}

export function useSolar() {
  const [solar, setSolar] = useState<SolarNow | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      solarProvider
        .getSolarNow()
        .then((s) => {
          if (!cancelled) setSolar(s);
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  return solar;
}
