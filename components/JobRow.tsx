"use client";

import { formatTime } from "@/lib/dates";
import { tickedByName, coinsLabel } from "@/lib/swaps";
import type { DayJob } from "@/lib/hooks";
import type { Profile } from "@/lib/types";

/** A tickable job row — used on both the kid's Today and the parent's "Yours". */
export function JobRow({
  item,
  members,
  color,
  canOffer,
  onToggle,
  onOffer,
  nameOf,
}: {
  item: DayJob;
  members: Profile[];
  color: string;
  canOffer: boolean;
  onToggle: () => void;
  onOffer: () => void;
  nameOf: (id: string | null) => string;
}) {
  const { job, log, done, swap, offer } = item;
  const due = formatTime(job.due_time);
  const ticker = tickedByName(log, item.ownerId, members);

  return (
    <li>
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
        <button
          onClick={onToggle}
          aria-pressed={done}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
        >
          <Check done={done} color={color} />
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate font-medium ${
                done ? "text-ink-faint line-through" : "text-ink"
              }`}
            >
              {job.title}
            </span>
            {(due || job.category) && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                {[job.category, due && `by ${due}`].filter(Boolean).join(" · ")}
              </span>
            )}
            {swap && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                Doing this for {nameOf(swap.from_member)}
                {swap.coins > 0 ? ` · ${coinsLabel(swap.coins)}` : ""}
              </span>
            )}
            {offer && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                Offered to {nameOf(offer.to_member)}
                {offer.coins > 0 ? ` · ${coinsLabel(offer.coins)}` : ""} · waiting
              </span>
            )}
            {ticker && (
              <span className="mt-0.5 block truncate text-sm text-ink-soft">
                Ticked by {ticker}
              </span>
            )}
          </span>
        </button>

        {canOffer && (
          <button
            onClick={onOffer}
            className="shrink-0 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-soft"
          >
            {offer ? "Re-offer" : "Offer to swap"}
          </button>
        )}
      </div>
    </li>
  );
}

function Check({ done, color }: { done: boolean; color: string }) {
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
      style={{
        borderColor: done ? color : "#D3D7DD",
        backgroundColor: done ? color : "transparent",
      }}
    >
      {done && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M5 12.5 10 17.5 19 7"
            stroke="#fff"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}
