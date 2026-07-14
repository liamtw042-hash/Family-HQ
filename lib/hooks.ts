"use client";

/**
 * Shared data hooks.
 *
 * Every page used to open its own Supabase client, run its own fetch and wire
 * its own Realtime channel, which meant the same query lived in four places and
 * drifted. Each hook here owns one slice of household data: it loads it,
 * subscribes to changes, and hands back the rows plus the actions that write to
 * them. Pages render; hooks fetch.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRealtime, upsertById, newId, type ChangePayload } from "@/lib/realtime";
import { isDueToday, weekday } from "@/lib/dates";
import { WEEKDAY_LONG } from "@/lib/constants";
import { effectiveOwnerId, acceptedSwapFor, openOfferFor } from "@/lib/swaps";
import { fetchDoneUnpaid, fetchPendingCoins, type PayLine } from "@/lib/coins";
import type {
  CoinEntry,
  DinnerSlot,
  Job,
  JobClaim,
  JobLog,
  JobSwap,
  Privilege,
  PrivilegeRequest,
  ShoppingItem,
} from "@/lib/types";

/** The one browser client, memoised so a page never makes a second one. */
export function useSupabase() {
  const [supabase] = useState(() => createClient());
  return supabase;
}

// Realtime topics must be unique per subscriber, not per page, or two screens
// that watch the same table collide on the same channel name.
let channelSeq = 0;
function useChannelName(base: string) {
  const ref = useRef<string>();
  if (!ref.current) ref.current = `${base}-${(channelSeq += 1)}`;
  return ref.current;
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

/** Every active job in the household, kept live. */
export function useJobs(householdId: string) {
  const supabase = useSupabase();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannelName(`jobs-${householdId}`);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("jobs")
        .select("*")
        .eq("household_id", householdId)
        .eq("active", true)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      setJobs((data ?? []) as Job[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, householdId]);

  useRealtime(
    channel,
    [
      {
        table: "jobs",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setJobs((prev) => prev.filter((j) => j.id !== oldId));
            return;
          }
          const job = payload.new as Job;
          setJobs((prev) =>
            job.active ? upsertById(prev, job) : prev.filter((j) => j.id !== job.id),
          );
        },
      },
    ],
    [householdId],
  );

  const addJob = useCallback((job: Job) => {
    setJobs((prev) => upsertById(prev, job));
  }, []);

  const deleteJob = useCallback(
    async (id: string) => {
      let snapshot: Job[] = [];
      setJobs((prev) => {
        snapshot = prev;
        return prev.filter((j) => j.id !== id);
      });
      const { error } = await supabase.from("jobs").delete().eq("id", id);
      if (error) setJobs(snapshot);
    },
    [supabase],
  );

  return { jobs, loaded, addJob, deleteJob };
}

// ---------------------------------------------------------------------------
// Today's jobs — the swap-aware view of one day
// ---------------------------------------------------------------------------

/**
 * There is at most one log per job per day, so a log is identified by its job —
 * which also means an optimistic row (with a made-up id) is replaced by the real
 * one when it arrives, rather than sitting next to it.
 */
function upsertLog(logs: JobLog[], row: JobLog): JobLog[] {
  const idx = logs.findIndex((l) => l.job_id === row.job_id);
  if (idx === -1) return [...logs, row];
  const copy = logs.slice();
  copy[idx] = row;
  return copy;
}

/** A job as it stands today: who it belongs to, whether it's done, how it moved. */
export interface DayJob {
  job: Job;
  log: JobLog | undefined;
  done: boolean;
  /** Whose job this is *today* — the swap accepter if there was one, else the owner. */
  ownerId: string | null;
  /** The swap that moved it today, if any. */
  swap: JobSwap | null;
  /** An offer on it that's still waiting on an answer. */
  offer: JobSwap | null;
}

/**
 * One day's jobs, logs and swaps, and the actions that change them.
 *
 * The list of jobs and the "how many are left" count come from the same array,
 * so the summary can never claim you're finished while a job sits unticked
 * underneath it.
 */
export function useDay(householdId: string, memberId: string, dateISO: string) {
  const supabase = useSupabase();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [logs, setLogs] = useState<JobLog[]>([]);
  const [swaps, setSwaps] = useState<JobSwap[]>([]);
  const [claims, setClaims] = useState<JobClaim[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannelName(`day-${householdId}`);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Yesterday's unanswered offers are dead; sweep before we read.
      await supabase.rpc("expire_swaps");

      const [jobsRes, logsRes, swapsRes, claimsRes] = await Promise.all([
        supabase
          .from("jobs")
          .select("*")
          .eq("household_id", householdId)
          .eq("active", true)
          .order("created_at", { ascending: true }),
        supabase
          .from("job_logs")
          .select("*")
          .eq("household_id", householdId)
          .eq("due_date", dateISO),
        supabase
          .from("job_swaps")
          .select("*")
          .eq("household_id", householdId)
          .eq("due_date", dateISO),
        supabase
          .from("job_claims")
          .select("*")
          .eq("household_id", householdId)
          .eq("due_date", dateISO),
      ]);
      if (cancelled) return;

      setJobs(((jobsRes.data ?? []) as Job[]).filter((j) => isDueToday(j)));
      setLogs((logsRes.data ?? []) as JobLog[]);
      setSwaps((swapsRes.data ?? []) as JobSwap[]);
      setClaims((claimsRes.data ?? []) as JobClaim[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, householdId, dateISO]);

  useRealtime(
    channel,
    [
      {
        table: "jobs",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setJobs((prev) => prev.filter((j) => j.id !== oldId));
            return;
          }
          const job = payload.new as Job;
          setJobs((prev) =>
            job.active && isDueToday(job)
              ? upsertById(prev, job)
              : prev.filter((j) => j.id !== job.id),
          );
        },
      },
      {
        table: "job_logs",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setLogs((prev) => prev.filter((l) => l.id !== oldId));
            return;
          }
          const row = payload.new as JobLog;
          if (row.due_date !== dateISO) return;
          setLogs((prev) => upsertLog(prev, row));
        },
      },
      {
        table: "job_swaps",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setSwaps((prev) => prev.filter((s) => s.id !== oldId));
            return;
          }
          const row = payload.new as JobSwap;
          if (row.due_date !== dateISO) return;
          setSwaps((prev) => upsertById(prev, row));
        },
      },
      {
        table: "job_claims",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setClaims((prev) => prev.filter((c) => c.id !== oldId));
            return;
          }
          const row = payload.new as JobClaim;
          if (row.due_date !== dateISO) return;
          setClaims((prev) => upsertById(prev, row));
        },
      },
    ],
    [householdId, dateISO],
  );

  // The single source of truth for the day. Everything on screen — the list,
  // the count, the parent's progress rows — is read off this.
  const dayJobs: DayJob[] = useMemo(() => {
    const logFor = new Map(logs.map((l) => [l.job_id, l]));
    return jobs.map((job) => {
      const log = logFor.get(job.id);
      return {
        job,
        log,
        done: log?.status === "done",
        ownerId: effectiveOwnerId(job, dateISO, swaps, claims),
        swap: acceptedSwapFor(job, dateISO, swaps),
        offer: openOfferFor(job, dateISO, swaps),
      };
    });
  }, [jobs, logs, swaps, claims, dateISO]);

  // The pool: unowned jobs, still up for grabs today.
  const pool = useMemo(
    () => dayJobs.filter((d) => d.job.owner_id === null && d.ownerId === null && !d.done),
    [dayJobs],
  );

  const mine = useMemo(
    () => dayJobs.filter((d) => d.ownerId === memberId),
    [dayJobs, memberId],
  );

  /** Offers waiting on this member's yes or no. */
  const offersToMe = useMemo(
    () => swaps.filter((s) => s.status === "offered" && s.to_member === memberId),
    [swaps, memberId],
  );

  /** Offers this member has made that nobody has answered yet. */
  const offersFromMe = useMemo(
    () => swaps.filter((s) => s.status === "offered" && s.from_member === memberId),
    [swaps, memberId],
  );

  /** Swaps that actually happened today — the quiet line on a parent's Today. */
  const settledSwaps = useMemo(
    () => swaps.filter((s) => s.status === "accepted"),
    [swaps],
  );

  const toggle = useCallback(
    async (item: DayJob) => {
      const previous = logs;
      const optimistic: JobLog = {
        ...(item.log ?? {
          id: `optimistic-${item.job.id}`,
          household_id: householdId,
          job_id: item.job.id,
          due_date: dateISO,
          paid_at: null,
          coins_awarded: null,
          created_at: new Date().toISOString(),
        }),
        status: item.done ? "todo" : "done",
        completed_at: item.done ? null : new Date().toISOString(),
        completed_by: item.done ? null : memberId,
      } as JobLog;

      setLogs((prev) => upsertLog(prev, optimistic));

      const { error } = item.done
        ? await supabase.rpc("untick_job", {
            p_job_id: item.job.id,
            p_due_date: dateISO,
          })
        : await supabase.rpc("tick_job", {
            p_job_id: item.job.id,
            p_due_date: dateISO,
          });

      if (error) setLogs(previous);
    },
    [supabase, householdId, dateISO, memberId, logs],
  );

  /** Offer one of your jobs to someone else, with coins attached (0 is fine). */
  const offerSwap = useCallback(
    async (jobId: string, toMember: string, coins: number) => {
      const { error } = await supabase.rpc("offer_swap", {
        p_job_id: jobId,
        p_due_date: dateISO,
        p_to_member: toMember,
        p_coins: coins,
      });
      // The row arrives over Realtime; no optimistic insert to unwind.
      return error?.message ?? null;
    },
    [supabase, dateISO],
  );

  /** Take on (or turn down) a job you were offered. Coins move on accept. */
  const decideSwap = useCallback(
    async (swapId: string, accept: boolean) => {
      const previous = swaps;
      setSwaps((prev) =>
        prev.map((s) =>
          s.id === swapId
            ? { ...s, status: accept ? "accepted" : "declined", decided_at: new Date().toISOString() }
            : s,
        ),
      );
      const { error } = await supabase.rpc("decide_swap", {
        p_swap_id: swapId,
        p_accept: accept,
      });
      if (error) {
        setSwaps(previous);
        return error.message;
      }
      return null;
    },
    [supabase, swaps],
  );

  // Take an unowned job from the pool. It becomes yours for the day and pays
  // out at Payday like anything else.
  const claim = useCallback(
    async (jobId: string): Promise<string | null> => {
      const optimistic: JobClaim = {
        id: newId(),
        household_id: householdId,
        job_id: jobId,
        due_date: dateISO,
        member_id: memberId,
        created_at: new Date().toISOString(),
      };
      setClaims((prev) => upsertById(prev, optimistic));
      const { error } = await supabase.rpc("claim_job", {
        p_job_id: jobId,
        p_due_date: dateISO,
      });
      if (error) {
        setClaims((prev) => prev.filter((c) => c.id !== optimistic.id));
        return error.message;
      }
      return null;
    },
    [supabase, householdId, dateISO, memberId],
  );

  return {
    loaded,
    dayJobs,
    mine,
    pool,
    offersToMe,
    offersFromMe,
    settledSwaps,
    toggle,
    offerSwap,
    decideSwap,
    claim,
  };
}

// ---------------------------------------------------------------------------
// Coins
// ---------------------------------------------------------------------------

export function useCoins(householdId: string, memberId: string) {
  const supabase = useSupabase();
  const [ledger, setLedger] = useState<CoinEntry[]>([]);
  const [pendingCoins, setPendingCoins] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannelName(`coins-${householdId}`);

  const loadPending = useCallback(async () => {
    setPendingCoins(await fetchPendingCoins(supabase, householdId, memberId));
  }, [supabase, householdId, memberId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("coin_ledger")
        .select("*")
        .eq("household_id", householdId)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      setLedger((data ?? []) as CoinEntry[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, householdId]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  useRealtime(
    channel,
    [
      {
        table: "coin_ledger",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType !== "INSERT") return; // the ledger is append-only
          setLedger((prev) => upsertById(prev, payload.new as CoinEntry));
        },
      },
      {
        // A tick, a swap or a Payday stamp all change what's owed.
        table: "job_logs",
        filter: `household_id=eq.${householdId}`,
        onChange: () => loadPending(),
      },
      {
        table: "job_swaps",
        filter: `household_id=eq.${householdId}`,
        onChange: () => loadPending(),
      },
    ],
    [householdId, loadPending],
  );

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of ledger) {
      map.set(entry.member_id, (map.get(entry.member_id) ?? 0) + entry.delta);
    }
    return map;
  }, [ledger]);

  const balance = balances.get(memberId) ?? 0;

  /** Parent-only: a manual add or take-away. RLS turns a kid's attempt down. */
  const adjust = useCallback(
    async (targetId: string, delta: number, reason: string, createdBy: string) => {
      const id = newId();
      const optimistic: CoinEntry = {
        id,
        household_id: householdId,
        member_id: targetId,
        delta,
        reason,
        created_by: createdBy,
        created_at: new Date().toISOString(),
      };
      setLedger((prev) => [optimistic, ...prev]);
      const { error } = await supabase.from("coin_ledger").insert({
        id,
        household_id: householdId,
        member_id: targetId,
        delta,
        reason,
        created_by: createdBy,
      });
      if (error) setLedger((prev) => prev.filter((e) => e.id !== id));
    },
    [supabase, householdId],
  );

  return { ledger, balances, balance, pendingCoins, loaded, adjust };
}

// ---------------------------------------------------------------------------
// Privileges + requests
// ---------------------------------------------------------------------------

export function usePrivileges(householdId: string, memberId: string) {
  const supabase = useSupabase();
  const [privileges, setPrivileges] = useState<Privilege[]>([]);
  const [requests, setRequests] = useState<PrivilegeRequest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannelName(`privileges-${householdId}`);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [privRes, reqRes] = await Promise.all([
        supabase
          .from("privileges")
          .select("*")
          .eq("household_id", householdId)
          .order("created_at", { ascending: true }),
        supabase.from("privilege_requests").select("*").eq("household_id", householdId),
      ]);
      if (cancelled) return;
      setPrivileges((privRes.data ?? []) as Privilege[]);
      setRequests((reqRes.data ?? []) as PrivilegeRequest[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, householdId]);

  useRealtime(
    channel,
    [
      {
        table: "privileges",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setPrivileges((prev) => prev.filter((p) => p.id !== oldId));
          } else {
            setPrivileges((prev) => upsertById(prev, payload.new as Privilege));
          }
        },
      },
      {
        table: "privilege_requests",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setRequests((prev) => prev.filter((r) => r.id !== oldId));
          } else {
            setRequests((prev) => upsertById(prev, payload.new as PrivilegeRequest));
          }
        },
      },
    ],
    [householdId],
  );

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === "pending"),
    [requests],
  );

  const request = useCallback(
    async (privilegeId: string) => {
      const id = newId();
      const optimistic: PrivilegeRequest = {
        id,
        household_id: householdId,
        privilege_id: privilegeId,
        member_id: memberId,
        status: "pending",
        note: null,
        created_at: new Date().toISOString(),
        decided_at: null,
        decided_by: null,
      };
      setRequests((prev) => [...prev, optimistic]);
      const { error } = await supabase.from("privilege_requests").insert({
        id,
        household_id: householdId,
        privilege_id: privilegeId,
        member_id: memberId,
      });
      if (error) setRequests((prev) => prev.filter((r) => r.id !== id));
    },
    [supabase, householdId, memberId],
  );

  const decide = useCallback(
    async (requestId: string, approve: boolean) => {
      const previous = requests;
      setRequests((prev) => prev.filter((r) => r.id !== requestId)); // optimistic
      const { error } = await supabase.rpc("decide_request", {
        p_request_id: requestId,
        p_approve: approve,
        p_note: null,
      });
      if (error) setRequests(previous);
    },
    [supabase, requests],
  );

  const addPrivilege = useCallback(
    async (title: string, cost: number) => {
      const { data, error } = await supabase
        .from("privileges")
        .insert({ household_id: householdId, title, cost })
        .select()
        .single();
      if (!error && data) setPrivileges((prev) => upsertById(prev, data as Privilege));
    },
    [supabase, householdId],
  );

  const togglePrivilege = useCallback(
    async (priv: Privilege) => {
      setPrivileges((prev) =>
        prev.map((p) => (p.id === priv.id ? { ...p, active: !p.active } : p)),
      );
      const { error } = await supabase
        .from("privileges")
        .update({ active: !priv.active })
        .eq("id", priv.id);
      if (error) {
        setPrivileges((prev) =>
          prev.map((p) => (p.id === priv.id ? { ...p, active: priv.active } : p)),
        );
      }
    },
    [supabase],
  );

  const removePrivilege = useCallback(
    async (priv: Privilege) => {
      let snapshot: Privilege[] = [];
      setPrivileges((prev) => {
        snapshot = prev;
        return prev.filter((p) => p.id !== priv.id);
      });
      const { error } = await supabase.from("privileges").delete().eq("id", priv.id);
      if (error) setPrivileges(snapshot);
    },
    [supabase],
  );

  return {
    privileges,
    requests,
    pendingRequests,
    loaded,
    request,
    decide,
    addPrivilege,
    togglePrivilege,
    removePrivilege,
  };
}

// ---------------------------------------------------------------------------
// Payday
// ---------------------------------------------------------------------------

/** Done-but-unpaid jobs in a window, pointed at whoever actually did them. */
export function usePayLines(householdId: string, startISO: string, endISO: string) {
  const supabase = useSupabase();
  const [lines, setLines] = useState<PayLine[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setLoaded(false);
    setLines(await fetchDoneUnpaid(supabase, householdId, startISO, endISO));
    setLoaded(true);
  }, [supabase, householdId, startISO, endISO]);

  useEffect(() => {
    load();
  }, [load]);

  const drop = useCallback((logIds: string[]) => {
    const gone = new Set(logIds);
    setLines((prev) => prev.filter((l) => !gone.has(l.logId)));
  }, []);

  return { lines, loaded, reload: load, drop };
}

// ---------------------------------------------------------------------------
// Shopping
// ---------------------------------------------------------------------------

export function useShopping(householdId: string, memberId: string) {
  const supabase = useSupabase();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannelName(`shopping-${householdId}`);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("shopping_items")
        .select("*")
        .eq("household_id", householdId)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      setItems((data ?? []) as ShoppingItem[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, householdId]);

  useRealtime(
    channel,
    [
      {
        table: "shopping_items",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) setItems((prev) => prev.filter((i) => i.id !== oldId));
          } else {
            setItems((prev) => upsertById(prev, payload.new as ShoppingItem));
          }
        },
      },
    ],
    [householdId],
  );

  const add = useCallback(
    async (name: string, category: string) => {
      const id = newId();
      const optimistic: ShoppingItem = {
        id,
        household_id: householdId,
        name,
        category,
        added_by: memberId,
        checked: false,
        for_meal: null,
        created_at: new Date().toISOString(),
      };
      setItems((prev) => [...prev, optimistic]);
      const { error } = await supabase.from("shopping_items").insert({
        id,
        household_id: householdId,
        name,
        category,
        added_by: memberId,
      });
      if (error) setItems((prev) => prev.filter((i) => i.id !== id));
    },
    [supabase, householdId, memberId],
  );

  const toggle = useCallback(
    async (item: ShoppingItem) => {
      const next = !item.checked;
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, checked: next } : i)),
      );
      const { error } = await supabase
        .from("shopping_items")
        .update({ checked: next })
        .eq("id", item.id);
      if (error) {
        setItems((prev) =>
          prev.map((i) => (i.id === item.id ? { ...i, checked: !next } : i)),
        );
      }
    },
    [supabase],
  );

  const clearChecked = useCallback(async () => {
    let snapshot: ShoppingItem[] = [];
    setItems((prev) => {
      snapshot = prev;
      return prev.filter((i) => !i.checked);
    });
    const { error } = await supabase
      .from("shopping_items")
      .delete()
      .eq("household_id", householdId)
      .eq("checked", true);
    if (error) setItems(snapshot);
  }, [supabase, householdId]);

  const unchecked = useMemo(() => items.filter((i) => !i.checked), [items]);
  const checked = useMemo(() => items.filter((i) => i.checked), [items]);

  return { items, unchecked, checked, loaded, add, toggle, clearChecked };
}

// ---------------------------------------------------------------------------
// Dinner
// ---------------------------------------------------------------------------

export function useDinner(householdId: string) {
  const supabase = useSupabase();
  const [slots, setSlots] = useState<DinnerSlot[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channel = useChannelName(`dinner-${householdId}`);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("dinner_slots")
        .select("*")
        .eq("household_id", householdId)
        .order("weekday", { ascending: true });
      if (cancelled) return;
      setSlots((data ?? []) as DinnerSlot[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, householdId]);

  useRealtime(
    channel,
    [
      {
        table: "dinner_slots",
        filter: `household_id=eq.${householdId}`,
        onChange: (payload: ChangePayload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as DinnerSlot;
          setSlots((prev) =>
            prev.some((s) => s.weekday === row.weekday)
              ? prev.map((s) => (s.weekday === row.weekday ? row : s))
              : [...prev, row].sort((a, b) => a.weekday - b.weekday),
          );
        },
      },
    ],
    [householdId],
  );

  const save = useCallback(
    async (wd: number, meal: string | null, cookId: string | null) => {
      let snapshot: DinnerSlot[] = [];
      setSlots((prev) => {
        snapshot = prev;
        return prev.map((s) =>
          s.weekday === wd ? { ...s, meal, cook_id: cookId } : s,
        );
      });
      const { error } = await supabase
        .from("dinner_slots")
        .update({ meal, cook_id: cookId })
        .eq("household_id", householdId)
        .eq("weekday", wd);
      if (error) setSlots(snapshot);
    },
    [supabase, householdId],
  );

  // The cook or a parent lists what the meal needs. Goes through a
  // security-definer function so a kid cook can set ingredients without being
  // able to change the meal or the cook.
  const saveIngredients = useCallback(
    async (wd: number, ingredients: string[]) => {
      let snapshot: DinnerSlot[] = [];
      setSlots((prev) => {
        snapshot = prev;
        return prev.map((s) => (s.weekday === wd ? { ...s, ingredients } : s));
      });
      const { error } = await supabase.rpc("set_ingredients", {
        p_weekday: wd,
        p_ingredients: ingredients,
      });
      if (error) setSlots(snapshot);
    },
    [supabase],
  );

  // Put every ingredient on the shopping list at once, tagged with the meal,
  // skipping anything from that meal already sitting unchecked on the list.
  const addToShopping = useCallback(
    async (slot: DinnerSlot, memberId: string): Promise<number> => {
      const tag = `${WEEKDAY_LONG[slot.weekday]} — ${slot.meal ?? "dinner"}`;
      const wanted = (slot.ingredients ?? []).map((s) => s.trim()).filter(Boolean);
      if (wanted.length === 0) return 0;

      const { data: existing } = await supabase
        .from("shopping_items")
        .select("name")
        .eq("household_id", householdId)
        .eq("for_meal", tag)
        .eq("checked", false);
      const have = new Set(
        ((existing ?? []) as { name: string }[]).map((r) => r.name.trim().toLowerCase()),
      );

      const toAdd = wanted.filter((name) => !have.has(name.toLowerCase()));
      if (toAdd.length === 0) return 0;

      const rows = toAdd.map((name) => ({
        id: newId(),
        household_id: householdId,
        name,
        category: "Other",
        added_by: memberId,
        for_meal: tag,
      }));
      const { error } = await supabase.from("shopping_items").insert(rows);
      return error ? 0 : toAdd.length;
    },
    [supabase, householdId],
  );

  const tonight = useMemo(
    () => slots.find((s) => s.weekday === weekday()) ?? null,
    [slots],
  );

  return { slots, tonight, loaded, save, saveIngredients, addToShopping };
}
