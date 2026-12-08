"use client";

import { useMemo, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { inputClass, labelClass } from "@/components/AuthShell";
import { useHousehold } from "@/components/household-context";
import { useSupabase } from "@/lib/hooks";
import { useCalendarLinks } from "@/lib/home-hooks";
import { todayISO } from "@/lib/dates";
import { addDays } from "@/lib/rotation";
import { WEEKDAY_LONG } from "@/lib/constants";

const CAL_COLOURS = ["#0D9488", "#3B82F6", "#8B5CF6", "#EC4899", "#F59E0B", "#EF4444"];

/** Parent-only settings for the Home hub. */
export function HomeSettingsSheet({ onClose }: { onClose: () => void }) {
  const { household, refreshHousehold } = useHousehold();
  const supabase = useSupabase();

  const [petName, setPetName] = useState(household.pet_name);
  const [binDay, setBinDay] = useState<string>(
    household.bin_day === null ? "" : String(household.bin_day),
  );
  const [binWeekly, setBinWeekly] = useState(household.bin_weekly);
  const [binA, setBinA] = useState(household.bin_alt_a);
  const [binB, setBinB] = useState(household.bin_alt_b);
  const [nextAlt, setNextAlt] = useState<"a" | "b" | "">("");
  const [threshold, setThreshold] = useState(String(household.solar_threshold_w));
  const [place, setPlace] = useState(household.location_name);
  const [lat, setLat] = useState(String(household.location_lat));
  const [lon, setLon] = useState(String(household.location_lon));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The next collection on or after today, for lining up the fortnights.
  const nextCollection = useMemo(() => {
    if (binDay === "") return null;
    const today = todayISO();
    for (let i = 0; i < 7; i += 1) {
      const iso = addDays(today, i);
      const [y, m, d] = iso.split("-").map(Number);
      if (new Date(y, m - 1, d).getDay() === Number(binDay)) return iso;
    }
    return null;
  }, [binDay]);

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);

    let anchor = household.bin_alt_anchor;
    if (nextCollection && nextAlt) {
      anchor = nextAlt === "a" ? nextCollection : addDays(nextCollection, -7);
    }

    const { error } = await supabase
      .from("households")
      .update({
        pet_name: petName.trim() || "the dog",
        bin_day: binDay === "" ? null : Number(binDay),
        bin_weekly: binWeekly.trim() || "Red",
        bin_alt_a: binA.trim() || "Yellow",
        bin_alt_b: binB.trim() || "Green",
        bin_alt_anchor: binDay === "" ? null : anchor,
        solar_threshold_w: Math.max(0, Math.round(Number(threshold) || 1500)),
        location_name: place.trim() || "Home",
        location_lat: Number(lat) || household.location_lat,
        location_lon: Number(lon) || household.location_lon,
      })
      .eq("id", household.id);

    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    await refreshHousehold();
    setSaved(true);
  }

  return (
    <Sheet title="Home settings" onClose={onClose}>
      <div className="space-y-7">
        <Section title="Dog">
          <label className={labelClass} htmlFor="petName">
            Dog&rsquo;s name
          </label>
          <input
            id="petName"
            value={petName}
            onChange={(e) => setPetName(e.target.value)}
            className={inputClass}
            placeholder="Bella"
          />
        </Section>

        <Section title="Bins">
          <label className={labelClass} htmlFor="binDay">
            Collection day
          </label>
          <select
            id="binDay"
            value={binDay}
            onChange={(e) => setBinDay(e.target.value)}
            className={inputClass}
          >
            <option value="">Not set</option>
            {WEEKDAY_LONG.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-ink-soft">
            Bins go out the night before. The reminder shows from 4pm.
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <div>
              <label className={labelClass} htmlFor="binWeekly">
                Every week
              </label>
              <input
                id="binWeekly"
                value={binWeekly}
                onChange={(e) => setBinWeekly(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="binA">
                Fortnightly
              </label>
              <input
                id="binA"
                value={binA}
                onChange={(e) => setBinA(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="binB">
                Other weeks
              </label>
              <input
                id="binB"
                value={binB}
                onChange={(e) => setBinB(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {nextCollection && (
            <div className="mt-3">
              <span className={labelClass}>
                Which one goes on {WEEKDAY_LONG[Number(binDay)]}{" "}
                {nextCollection === todayISO() ? "(today)" : "this week"}?
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(["a", "b"] as const).map((k) => (
                  <button
                    type="button"
                    key={k}
                    onClick={() => setNextAlt(k)}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${
                      nextAlt === k ? "border-ink bg-canvas text-ink" : "border-line text-ink-soft"
                    }`}
                  >
                    {k === "a" ? binA : binB}
                  </button>
                ))}
              </div>
              {!household.bin_alt_anchor && !nextAlt && (
                <p className="mt-1.5 text-sm text-ink-soft">
                  Pick one so the app knows which fortnight is which.
                </p>
              )}
            </div>
          )}
        </Section>

        <Section title="Solar">
          <label className={labelClass} htmlFor="threshold">
            Say &ldquo;free power now&rdquo; when we&rsquo;re sending more than (watts)
          </label>
          <input
            id="threshold"
            type="number"
            inputMode="numeric"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1.5 text-sm text-ink-soft">
            Showing demo numbers until the inverter is connected.
          </p>
        </Section>

        <Section title="Weather">
          <label className={labelClass} htmlFor="place">
            Place name
          </label>
          <input
            id="place"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            className={inputClass}
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass} htmlFor="lat">
                Latitude
              </label>
              <input
                id="lat"
                inputMode="decimal"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="lon">
                Longitude
              </label>
              <input
                id="lon"
                inputMode="decimal"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </Section>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          onClick={save}
          disabled={saving}
          className="w-full rounded-xl bg-ink py-3 font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Saving…" : saved ? "Saved ✓" : "Save settings"}
        </button>

        <Calendars householdId={household.id} />

        <Section title="Kitchen iPad">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
            <li>
              On the iPad, open the app and sign up with a made-up email like{" "}
              <span className="font-medium text-ink">kitchen@family.local</span>.
            </li>
            <li>
              Choose <span className="font-medium text-ink">Join a family</span>, enter{" "}
              <span className="font-medium tracking-wider text-ink">{household.join_code}</span>{" "}
              and pick <span className="font-medium text-ink">Kitchen iPad</span>.
            </li>
            <li>Share → Add to Home Screen, then open it from there.</li>
            <li>Settings → Display &amp; Brightness → Auto-Lock → Never.</li>
            <li>
              Optional: Settings → Accessibility → Guided Access, so the iPad stays on
              the app.
            </li>
          </ol>
        </Section>
      </div>
    </Sheet>
  );
}

function Calendars({ householdId }: { householdId: string }) {
  const { links, add, remove } = useCalendarLinks(householdId);
  const [name, setName] = useState("Family");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState(CAL_COLOURS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!url.trim()) return;
    setBusy(true);
    setError(null);
    const err = await add(name.trim() || "Calendar", url.trim(), color);
    setBusy(false);
    if (err) setError(err);
    else setUrl("");
  }

  return (
    <Section title="Calendars">
      {links.length > 0 && (
        <ul className="mb-3 space-y-2">
          {links.map((l) => (
            <li
              key={l.id}
              className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5"
            >
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: l.color }}
                aria-hidden="true"
              />
              <span className="flex-1 font-medium">{l.name}</span>
              <button onClick={() => remove(l.id)} className="text-sm font-medium text-ink-soft">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <details className="mb-3 rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">
        <summary className="cursor-pointer font-medium text-ink">
          How to get your iCloud calendar link
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>On an iPhone, open the Calendar app and tap Calendars.</li>
          <li>Tap the ⓘ next to the family calendar.</li>
          <li>Turn on Public Calendar, then tap Share Link → Copy.</li>
          <li>Paste it below.</li>
        </ol>
        <p className="mt-2">
          Anyone with the link can see the calendar, so only share it here. Events
          show up within about 10 minutes of being added.
        </p>
      </details>

      <div className="space-y-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          placeholder="Name, e.g. Family"
          aria-label="Calendar name"
        />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className={inputClass}
          placeholder="webcal://p…-caldav.icloud.com/published/…"
          aria-label="Calendar link"
          autoCapitalize="off"
          autoCorrect="off"
        />
        <div className="flex gap-2">
          {CAL_COLOURS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Colour ${c}`}
              aria-pressed={color === c}
              className={`h-8 w-8 rounded-full border-2 ${
                color === c ? "border-ink" : "border-transparent"
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          onClick={submit}
          disabled={busy || !url.trim()}
          className="w-full rounded-xl border border-line py-2.5 font-semibold text-ink disabled:opacity-50"
        >
          {busy ? "Adding…" : "Add calendar"}
        </button>
      </div>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        {title}
      </h3>
      {children}
    </section>
  );
}
