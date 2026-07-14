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
  members: Profile[];
  isParent: boolean;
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
      members: members ?? [],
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
    setState((s) => ({ ...s, members: data ?? s.members }));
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
            members: upsertById(s.members, row).sort((a, b) =>
              a.created_at.localeCompare(b.created_at),
            ),
          }));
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
        refreshMembers,
        signOut,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
