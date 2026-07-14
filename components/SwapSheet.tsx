"use client";

import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { inputClass, labelClass } from "@/components/AuthShell";
import type { Job, Profile } from "@/lib/types";

/**
 * Offer one of your jobs to someone else for today, with coins attached.
 * You can't offer coins you haven't got — the button won't let you, and the
 * database checks again anyway.
 */
export function SwapSheet({
  job,
  candidates,
  balance,
  onOffer,
  onClose,
}: {
  job: Job;
  candidates: Profile[];
  balance: number;
  onOffer: (toMember: string, coins: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const [toMember, setToMember] = useState(candidates[0]?.id ?? "");
  const [coins, setCoins] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = Math.max(0, Math.floor(Number(coins) || 0));
  const tooMuch = amount > balance;
  const who = candidates.find((c) => c.id === toMember);

  async function submit() {
    if (!toMember || tooMuch) return;
    setBusy(true);
    setError(null);
    const message = await onOffer(toMember, amount);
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
                        toMember === c.id
                          ? "border-accent bg-accent-soft"
                          : "border-line bg-white"
                      }`}
                    >
                      <Avatar name={c.name} color={c.color} size="sm" />
                      <span className="font-medium">{c.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <label className={labelClass} htmlFor="swapCoins">
                Coins you&rsquo;ll pay them
              </label>
              <input
                id="swapCoins"
                type="number"
                inputMode="numeric"
                min={0}
                max={balance}
                value={coins}
                onChange={(e) => setCoins(e.target.value)}
                className={inputClass}
              />
              <p className="mt-1.5 text-sm text-ink-soft">
                {tooMuch
                  ? `You only have ${balance} coins.`
                  : `You have ${balance} coins. Zero is fine — they can still say yes.`}
              </p>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              onClick={submit}
              disabled={busy || !toMember || tooMuch}
              className="w-full rounded-xl bg-accent py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy
                ? "Offering…"
                : `Offer to ${who?.name ?? "them"}${amount > 0 ? ` for ${amount} coins` : ""}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
