/**
 * Solar. Every inverter brand has its own way in (Fronius, SolarEdge, Enphase,
 * Sungrow, GoodWe…), so the app only ever talks to this one shape. Adding the
 * real one means writing one provider; nothing else changes.
 */

export interface SolarNow {
  /** What the panels are making right now, in watts. */
  generatingW: number;
  /** What the house is using right now, in watts. */
  usingW: number;
  /** Positive = buying from the grid, negative = sending spare power to the grid. */
  gridW: number;
  updatedAt: number;
  /** True while we're showing made-up numbers. */
  demo: boolean;
}

export interface SolarProvider {
  getSolarNow(): Promise<SolarNow>;
}

/**
 * Made-up but believable numbers until the real inverter is hooked up: a
 * sunny-day curve (peaking around 6 kW at lunchtime) and a house that uses a
 * bit more in the morning and evening.
 */
export const demoSolar: SolarProvider = {
  async getSolarNow() {
    const now = new Date();
    const h = now.getHours() + now.getMinutes() / 60;
    const sun = h > 6 && h < 19.5 ? Math.sin(((h - 6) / 13.5) * Math.PI) : 0;
    const generatingW = Math.round(6200 * sun * sun ** 0.3);
    const base = 450 + (h > 6.5 && h < 8.5 ? 1200 : 0) + (h > 17 && h < 20.5 ? 1800 : 0);
    const usingW = Math.round(base + 150 * Math.sin(now.getMinutes() / 9));
    return {
      generatingW,
      usingW,
      gridW: usingW - generatingW,
      updatedAt: now.getTime(),
      demo: true,
    };
  },
};

/** The provider the app uses. Swap this when the inverter is known. */
export const solarProvider: SolarProvider = demoSolar;

/** "2.4 kW" / "650 W". */
export function formatWatts(w: number): string {
  const a = Math.abs(w);
  if (a >= 1000) return `${(a / 1000).toFixed(1)} kW`;
  return `${Math.round(a / 10) * 10} W`;
}
