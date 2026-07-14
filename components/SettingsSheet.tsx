"use client";

import { useHousehold } from "@/components/household-context";
import { Sheet } from "@/components/Sheet";
import { NotificationControls } from "@/components/NotificationSettings";

/** Everything that used to sit at the bottom of the home: invite code, notifications, sign out. */
export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { household, isParent, signOut } = useHousehold();

  return (
    <Sheet title="Settings" onClose={onClose}>
      {isParent && (
        <section className="mb-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
            Invite code
          </h3>
          <p className="select-all text-2xl font-semibold tabular-nums tracking-[0.25em]">
            {household.join_code}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            Share this so others can join {household.name}.
          </p>
        </section>
      )}

      <section className="mb-6">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
          Notifications
        </h3>
        <NotificationControls />
      </section>

      <button
        onClick={signOut}
        className="w-full rounded-xl border border-line bg-white py-3 font-medium text-ink-soft"
      >
        Sign out
      </button>
    </Sheet>
  );
}
