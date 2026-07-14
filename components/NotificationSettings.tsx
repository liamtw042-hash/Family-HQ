"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/household-context";
import {
  isPushSupported,
  isIOS,
  isStandalone,
  currentSubscription,
  enablePush,
  disablePush,
} from "@/lib/push";

export function NotificationSettings({ onClose }: { onClose: () => void }) {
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
    await supabase
      .from("profiles")
      .update({ wrap_time: value || null })
      .eq("id", profile.id);
    setWrapSaved(true);
  }

  // On iOS, push only works once the app is added to the Home Screen.
  const needsInstall = caps.ios && !caps.standalone;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/30"
      onClick={onClose}
    >
      <div
        className="w-full max-w-app rounded-t-2xl bg-white p-5 pb-8"
        style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Notification settings"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Notifications</h2>
          <button onClick={onClose} className="text-sm font-medium text-ink-soft">
            Done
          </button>
        </div>

        {needsInstall ? (
          <div className="rounded-xl border border-line bg-canvas p-4 text-sm text-ink-soft">
            <p className="font-medium text-ink">Add Family HQ to your Home Screen first</p>
            <p className="mt-1.5">
              On iPhone, reminders only work from the installed app. Tap the{" "}
              <span className="font-medium text-ink">Share</span> button, then{" "}
              <span className="font-medium text-ink">Add to Home Screen</span>. Open
              Family HQ from there and come back here to switch reminders on.
            </p>
          </div>
        ) : !caps.supported ? (
          <p className="text-sm text-ink-soft">
            This browser can&rsquo;t do notifications. Try Chrome, or an installed
            app on your phone.
          </p>
        ) : (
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
        )}
      </div>
    </div>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
        on ? "bg-accent" : "bg-line"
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
