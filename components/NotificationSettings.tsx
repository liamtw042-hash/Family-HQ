"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/household-context";
import { Sheet } from "@/components/Sheet";
import {
  isPushSupported,
  isIOS,
  isStandalone,
  currentSubscription,
  enablePush,
  disablePush,
} from "@/lib/push";

/** The notification controls on their own, for use inside any sheet. */
export function NotificationControls() {
  const { profile, household, isParent } = useHousehold();
  const [supabase] = useState(() => createClient());

  const [caps, setCaps] = useState({ supported: false, ios: false, standalone: true });
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wrapTime, setWrapTime] = useState(profile.wrap_time ?? "");
  const [wrapSaved, setWrapSaved] = useState(false);

  useEffect(() => {
    setCaps({ supported: isPushSupported(), ios: isIOS(), standalone: isStandalone() });
    currentSubscription().then((s) => setEnabled(Boolean(s)));
  }, []);

  async function toggle() {
    setBusy(true);
    setError(null);
    if (enabled) {
      await disablePush();
      setEnabled(false);
    } else {
      const res = await enablePush(household.id, profile.id);
      if (res.ok) setEnabled(true);
      else setError(res.error ?? "Couldn't turn notifications on.");
    }
    setBusy(false);
  }

  async function saveWrap(value: string) {
    setWrapTime(value);
    setWrapSaved(false);
    await supabase.from("profiles").update({ wrap_time: value || null }).eq("id", profile.id);
    setWrapSaved(true);
  }

  const needsInstall = caps.ios && !caps.standalone;

  if (needsInstall) {
    return (
      <div className="rounded-xl border border-line bg-canvas p-4 text-sm text-ink-soft">
        <p className="font-medium text-ink">Add Family HQ to your Home Screen first</p>
        <p className="mt-1.5">
          On iPhone, reminders only work from the installed app. Tap the{" "}
          <span className="font-medium text-ink">Share</span> button, then{" "}
          <span className="font-medium text-ink">Add to Home Screen</span>. Open Family
          HQ from there and come back here to switch reminders on.
        </p>
      </div>
    );
  }

  if (!caps.supported) {
    return (
      <p className="text-sm text-ink-soft">
        This browser can&rsquo;t do notifications. Try Chrome, or an installed app on
        your phone.
      </p>
    );
  }

  return (
    <>
      <button
        onClick={toggle}
        disabled={busy}
        className="flex w-full items-center justify-between rounded-xl border border-line p-4 disabled:opacity-50"
      >
        <span className="text-left">
          <span className="block font-medium">Reminders on this device</span>
          <span className="block text-sm text-ink-soft">
            {isParent
              ? "Only your daily wrap-up — never nagged to nag."
              : "A ping when a job's due and not done."}
          </span>
        </span>
        <Switch on={enabled} />
      </button>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      {isParent && enabled && (
        <div className="mt-4">
          <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor="wrap">
            Daily wrap-up time
          </label>
          <input
            id="wrap"
            type="time"
            value={wrapTime}
            onChange={(e) => saveWrap(e.target.value)}
            className="w-full rounded-xl border border-line bg-white px-4 py-3"
          />
          <p className="mt-1.5 text-xs text-ink-faint">
            {wrapTime
              ? `We'll list what wasn't done at ${wrapTime}.${wrapSaved ? " Saved." : ""}`
              : "Leave empty for no wrap-up."}
          </p>
        </div>
      )}
    </>
  );
}

/** Standalone notifications sheet (used by the kid's Today). */
export function NotificationSettings({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Notifications" onClose={onClose}>
      <NotificationControls />
    </Sheet>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
        on ? "bg-ink" : "bg-line"
      }`}
      aria-hidden="true"
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          on ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </span>
  );
}
