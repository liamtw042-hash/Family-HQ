"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useRealtime, upsertById, type ChangePayload } from "@/lib/realtime";
import type { Household, Profile } from "@/lib/types";

interface HouseholdValue {
  user: User;
  profile: Profile;
  household: Household;
  /** The people in the house. The kitchen screen is a member, but not a person. */
  members: Profile[];
  isParent: boolean;
  isKitchen: boolean;
  /** Re-read the household row after a parent changes its settings. */
  refreshHousehold: () => Promise<void>;
  refreshMembers: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<HouseholdValue | null>(null);

export function useHousehold() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useHousehold must be used inside HouseholdProvider");
  return value;
}

function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center text-ink-soft">
      {children}
    </div>
  );
}

function people(rows: Profile[]): Profile[] {
  return rows.filter((m) => m.role !== "kitchen");
}

export function HouseholdProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [state, setState] = useState<{
    loading: boolean;
    user: User | null;
    profile: Profile | null;
    household: Household | null;
    members: Profile[];
  }>({ loading: true, user: null, profile: null, household: null, members: [] });

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/login");
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile) {
      router.replace("/onboarding");
      return;
    }

    const [{ data: household }, { data: members }] = await Promise.all([
      supabase.from("households").select("*").eq("id", profile.household_id).single(),
      supabase
        .from("profiles")
        .select("*")
        .eq("household_id", profile.household_id)
        .order("created_at", { ascending: true }),
    ]);

    setState({
      loading: false,
      user,
      profile,
      household: household ?? null,
      members: people(members ?? []),
    });
  }, [supabase, router]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    load();
  }, [load]);

  const refreshMembers = useCallback(async () => {
    if (!state.profile) return;
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("household_id", state.profile.household_id)
      .order("created_at", { ascending: true });
    setState((s) => ({ ...s, members: data ? people(data) : s.members }));
  }, [supabase, state.profile]);

  const refreshHousehold = useCallback(async () => {
    if (!state.profile) return;
    const { data } = await supabase
      .from("households")
      .select("*")
      .eq("id", state.profile.household_id)
      .single();
    if (data) setState((s) => ({ ...s, household: data as Household }));
  }, [supabase, state.profile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  }, [supabase, router]);

  // Keep the member list live: when someone joins (or changes their name),
  // everyone else's app updates without a reload.
  const householdId = state.profile?.household_id ?? "";
  useRealtime(
    `members-${householdId}`,
    [
      {
        table: "profiles",
        filter: householdId ? `household_id=eq.${householdId}` : undefined,
        onChange: (payload: ChangePayload) => {
          if (!householdId) return;
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string }).id;
            if (oldId) {
              setState((s) => ({ ...s, members: s.members.filter((m) => m.id !== oldId) }));
            }
            return;
          }
          const row = payload.new as Profile;
          setState((s) => ({
            ...s,
            members: people(upsertById(s.members, row)).sort((a, b) =>
              a.created_at.localeCompare(b.created_at),
            ),
          }));
        },
      },
      {
        // Settings a parent changes (bins, dog's name, solar) reach every screen.
        table: "households",
        filter: householdId ? `id=eq.${householdId}` : undefined,
        onChange: (payload: ChangePayload) => {
          if (!householdId || payload.eventType !== "UPDATE") return;
          setState((s) => ({ ...s, household: payload.new as Household }));
        },
      },
    ],
    [householdId],
  );

  if (!isSupabaseConfigured) {
    return (
      <FullScreen>
        <p className="max-w-xs">
          Add your Supabase keys to <code>.env.local</code> to get started. The
          setup steps are in the README.
        </p>
      </FullScreen>
    );
  }

  if (state.loading || !state.profile || !state.household || !state.user) {
    return (
      <FullScreen>
        <span className="animate-pulse">Loading…</span>
      </FullScreen>
    );
  }

  return (
    <Ctx.Provider
      value={{
        user: state.user,
        profile: state.profile,
        household: state.household,
        members: state.members,
        isParent: state.profile.role === "parent",
        isKitchen: state.profile.role === "kitchen",
        refreshHousehold,
        refreshMembers,
        signOut,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
