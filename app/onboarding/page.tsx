"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { AuthShell, inputClass, buttonClass, labelClass } from "@/components/AuthShell";
import type { Role } from "@/lib/types";

type Mode = "choose" | "create" | "join";

export default function OnboardingPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("choose");
  const [checking, setChecking] = useState(true);

  // Onboarding form state
  const [familyName, setFamilyName] = useState("");
  const [myName, setMyName] = useState("");
  const [code, setCode] = useState("");
  const [role, setRole] = useState<Role>("child");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // If they already belong to a family, don't make them onboard again.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setChecking(false);
      return;
    }
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("id")
        .eq("id", user.id)
        .maybeSingle();
      if (profile) {
        router.replace("/");
        return;
      }
      setChecking(false);
    })();
  }, [router]);

  async function createFamily(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("create_household", {
      household_name: familyName.trim(),
      member_name: myName.trim(),
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function joinFamily(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("join_household", {
      code: code.trim().toUpperCase(),
      member_name: myName.trim(),
      member_role: role,
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    router.replace(role === "kitchen" ? "/kitchen" : "/");
    router.refresh();
  }

  if (checking) {
    return (
      <AuthShell title="Family HQ">
        <p className="text-center text-ink-soft">One moment…</p>
      </AuthShell>
    );
  }

  if (mode === "choose") {
    return (
      <AuthShell title="Let's set up" subtitle="Start a new family, or join one.">
        <div className="space-y-3">
          <button
            onClick={() => setMode("create")}
            className="w-full rounded-2xl border border-line bg-white p-5 text-left shadow-card transition-colors hover:border-ink"
          >
            <p className="font-semibold">Start a family</p>
            <p className="mt-0.5 text-sm text-ink-soft">
              You&rsquo;ll be the parent and get a code to share.
            </p>
          </button>
          <button
            onClick={() => setMode("join")}
            className="w-full rounded-2xl border border-line bg-white p-5 text-left shadow-card transition-colors hover:border-ink"
          >
            <p className="font-semibold">Join a family</p>
            <p className="mt-0.5 text-sm text-ink-soft">
              Got a 6-letter code? Hop in.
            </p>
          </button>
        </div>
      </AuthShell>
    );
  }

  if (mode === "create") {
    return (
      <AuthShell title="Start a family">
        <form onSubmit={createFamily} className="space-y-4">
          <div>
            <label className={labelClass} htmlFor="familyName">
              Family name
            </label>
            <input
              id="familyName"
              required
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              className={inputClass}
              placeholder="The Whittys"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="myName">
              Your name
            </label>
            <input
              id="myName"
              required
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              className={inputClass}
              placeholder="Liam"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={buttonClass}>
            {busy ? "Setting up…" : "Create family"}
          </button>
          <BackButton onClick={() => setMode("choose")} />
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Join a family">
      <form onSubmit={joinFamily} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="code">
            Family code
          </label>
          <input
            id="code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className={`${inputClass} text-center text-lg font-semibold uppercase tracking-[0.3em]`}
            placeholder="ABC123"
            maxLength={6}
            autoCapitalize="characters"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="myName">
            Your name
          </label>
          <input
            id="myName"
            required
            value={myName}
            onChange={(e) => setMyName(e.target.value)}
            className={inputClass}
            placeholder="Mia"
          />
        </div>
        <div>
          <span className={labelClass}>I&rsquo;m a…</span>
          <div className="grid grid-cols-3 gap-2">
            {(["child", "parent", "kitchen"] as Role[]).map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => setRole(r)}
                className={`rounded-xl border px-2 py-3 font-medium transition-colors ${
                  role === r
                    ? "border-ink bg-canvas text-ink"
                    : "border-line bg-white text-ink-soft"
                }`}
              >
                {r === "child" ? "Kid" : r === "parent" ? "Parent" : "Kitchen iPad"}
              </button>
            ))}
          </div>
          {role === "kitchen" && (
            <p className="mt-2 text-sm text-ink-soft">
              For the screen on the kitchen wall. It can tick things off but can&rsquo;t
              change any settings. Call it something like &ldquo;Kitchen&rdquo;.
            </p>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? "Joining…" : "Join family"}
        </button>
        <BackButton onClick={() => setMode("choose")} />
      </form>
    </AuthShell>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full py-2 text-center text-sm font-medium text-ink-soft"
    >
      Back
    </button>
  );
}
