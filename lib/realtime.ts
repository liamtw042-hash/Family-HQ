"use client";

import { useEffect } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

// `any` values so handlers can cast payload.new/old to a concrete row type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ChangePayload = RealtimePostgresChangesPayload<{ [key: string]: any }>;

export interface TableSub {
  table: string;
  /** Postgres-changes filter, e.g. `household_id=eq.<uuid>`. */
  filter?: string;
  onChange: (payload: ChangePayload) => void;
}

/**
 * Subscribe one Realtime channel to several tables for the life of a screen.
 * Handlers should use functional setState so they never read stale state, and
 * `deps` should hold only stable identity values (e.g. the household id) — the
 * subs array is deliberately not a dependency, so we don't resubscribe on every
 * render. The channel is torn down on unmount: no leaked subscriptions.
 */
export function useRealtime(
  channelName: string,
  subs: TableSub[],
  deps: React.DependencyList,
) {
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(channelName);
    subs.forEach((s) => {
      channel.on(
        // supabase-js overloads for postgres_changes are finicky; cast through.
        "postgres_changes" as never,
        { event: "*", schema: "public", table: s.table, filter: s.filter } as never,
        s.onChange as never,
      );
    });
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Replace the row with the same id, or append it. Idempotent for echoes. */
export function upsertById<T extends { id: string }>(arr: T[], row: T): T[] {
  const idx = arr.findIndex((x) => x.id === row.id);
  if (idx === -1) return [...arr, row];
  const copy = arr.slice();
  copy[idx] = row;
  return copy;
}

/**
 * A real UUID generated client-side. We insert rows with this id so the Realtime
 * echo of our own write carries the same id and upsertById treats it as a no-op
 * — no flicker, no double-apply on top of the optimistic row.
 */
export function newId(): string {
  return crypto.randomUUID();
}
