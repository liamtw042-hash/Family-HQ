import { todayISO } from "./dates";
import { addDays } from "./rotation";
import type { Household } from "./types";

export interface BinNight {
  /** The evening they go out (the night before collection). */
  nightISO: string;
  collectionISO: string;
  bins: string[];
  /** True if the alternating bin couldn't be worked out (no anchor date set). */
  altUnknown: boolean;
  /** The bins go out tonight. */
  tonight: boolean;
}

/**
 * The next bin night: collection is on `bin_day`, bins go out the evening
 * before. The weekly bin goes every time; the other two take turns each
 * fortnight, lined up by `bin_alt_anchor` (any collection day bin_alt_a went).
 * Null when bins haven't been set up.
 */
export function nextBinNight(household: Household, now: Date = new Date()): BinNight | null {
  if (household.bin_day === null || household.bin_day === undefined) return null;

  const today = todayISO(now);
  // Once it's the collection morning, the night has passed: look ahead from tomorrow.
  let collection = today;
  for (let i = 0; i < 8; i += 1) {
    const iso = addDays(today, i);
    if (dow(iso) === household.bin_day && addDays(iso, -1) >= today) {
      collection = iso;
      break;
    }
  }

  const bins = [household.bin_weekly].filter(Boolean);
  let altUnknown = false;
  if (household.bin_alt_anchor) {
    const weeks = Math.round(
      (dayNumber(collection) - dayNumber(household.bin_alt_anchor)) / 7,
    );
    bins.push(weeks % 2 === 0 ? household.bin_alt_a : household.bin_alt_b);
  } else {
    altUnknown = true;
  }

  const night = addDays(collection, -1);
  return {
    nightISO: night,
    collectionISO: collection,
    bins: bins.filter(Boolean),
    altUnknown,
    tonight: night === today,
  };
}

/** Bin colour names → a dot colour for the screen. */
export function binColor(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("red")) return "#DC2626";
  if (n.includes("yellow")) return "#EAB308";
  if (n.includes("green")) return "#16A34A";
  if (n.includes("blue")) return "#2563EB";
  if (n.includes("purple")) return "#7C3AED";
  return "#64748B";
}

function dow(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}
