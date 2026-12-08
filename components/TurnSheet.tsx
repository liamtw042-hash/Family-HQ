"use client";

import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Sheet } from "@/components/Sheet";
import type { Job, Profile } from "@/lib/types";

/** Parent only: pick who does a job today. Picking the original person undoes it. */
export function TurnSheet({
  job,
  currentId,
  members,
  onPick,
  onClose,
}: {
  job: Job;
  currentId: string | null;
  members: Profile[];
  onPick: (memberId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(id: string) {
    if (id === currentId) {
      onClose();
      return;
    }
    setBusy(id);
    setError(null);
    const message = await onPick(id);
    setBusy(null);
    if (message) setError(message);
    else onClose();
  }

  return (
    <Sheet title={`Who does ${job.title} today?`} onClose={onClose}>
      <ul className="space-y-2">
        {members.map((m) => (
          <li key={m.id}>
            <button
              onClick={() => pick(m.id)}
              disabled={busy !== null}
              aria-pressed={m.id === currentId}
              className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left ${
                m.id === currentId ? "border-ink bg-canvas" : "border-line bg-white"
              }`}
            >
              <Avatar name={m.name} color={m.color} size="sm" />
              <span className="flex-1 font-medium">{m.name}</span>
              {m.id === currentId && <span className="text-sm text-ink-soft">Today</span>}
              {busy === m.id && <span className="text-sm text-ink-soft">Saving…</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-soft">
        Just for today. Tomorrow the turns carry on as normal.
      </p>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </Sheet>
  );
}
