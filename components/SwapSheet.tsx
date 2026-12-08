"use client";

import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { labelClass } from "@/components/AuthShell";
import type { Job, Profile } from "@/lib/types";

/** Ask one of the other kids to do your job today. They can say yes or no. */
export function SwapSheet({
  job,
  candidates,
  onOffer,
  onClose,
}: {
  job: Job;
  candidates: Profile[];
  onOffer: (toMember: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [toMember, setToMember] = useState(candidates[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const who = candidates.find((c) => c.id === toMember);

  async function submit() {
    if (!toMember) return;
    setBusy(true);
    setError(null);
    const message = await onOffer(toMember);
    setBusy(false);
    if (message) setError(message);
    else onClose();
  }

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
        aria-label={`Offer ${job.title} to someone else`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Offer {job.title}</h2>
          <button onClick={onClose} className="text-sm font-medium text-ink-soft">
            Cancel
          </button>
        </div>

        {candidates.length === 0 ? (
          <p className="text-sm text-ink-soft">
            There&rsquo;s nobody else in the family to offer this to yet.
          </p>
        ) : (
          <div className="space-y-4">
            <div>
              <span className={labelClass}>Who does it instead</span>
              <ul className="space-y-2">
                {candidates.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setToMember(c.id)}
                      aria-pressed={toMember === c.id}
                      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left ${
                        toMember === c.id ? "border-ink bg-canvas" : "border-line bg-white"
                      }`}
                    >
                      <Avatar name={c.name} color={c.color} size="sm" />
                      <span className="font-medium">{c.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-ink-soft">
                Today only. They can say yes or no.
              </p>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              onClick={submit}
              disabled={busy || !toMember}
              className="w-full rounded-xl bg-ink py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Offering…" : `Offer to ${who?.name ?? "them"}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
