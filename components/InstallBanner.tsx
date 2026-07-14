"use client";

import { useEffect, useState } from "react";
import { isIOS, isStandalone } from "@/lib/push";

const DISMISS_KEY = "familyhq-install-dismissed";

/**
 * iOS-only nudge: reminders need the app on the Home Screen. Shows once for
 * iPhone/iPad users who haven't installed it, and stays gone once dismissed
 * or once they're running standalone.
 */
export function InstallBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!isIOS() || isStandalone()) return;
    if (localStorage.getItem(DISMISS_KEY)) return;
    setShow(true);
  }, []);

  if (!show) return null;

  return (
    <div className="mx-auto max-w-app px-4 pt-3">
      <div className="flex items-start gap-3 rounded-xl border border-line bg-white p-3.5 shadow-card">
        <p className="flex-1 text-sm text-ink-soft">
          <span className="font-medium text-ink">Add Family HQ to your Home Screen</span>{" "}
          to get reminders — tap Share, then Add to Home Screen.
        </p>
        <button
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, "1");
            setShow(false);
          }}
          aria-label="Dismiss"
          className="shrink-0 rounded-lg px-2 py-1 text-sm font-medium text-ink-faint"
        >
          Not now
        </button>
      </div>
    </div>
  );
}
