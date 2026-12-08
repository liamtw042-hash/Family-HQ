"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { inputClass, labelClass } from "@/components/AuthShell";
import { FREQUENCIES, JOB_CATEGORIES, WEEKDAY_INITIAL } from "@/lib/constants";
import { todayISO } from "@/lib/dates";
import type { Frequency, Job, Profile, RotationEvery } from "@/lib/types";

const TURNS = "__turns__";

export function AddJobForm({
  householdId,
  members,
  onAdded,
  onClose,
}: {
  householdId: string;
  members: Profile[];
  onAdded: (job: Job) => void;
  onClose: () => void;
}) {
  const [supabase] = useState(() => createClient());
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [ownerId, setOwnerId] = useState(members[0]?.id ?? "");
  const [category, setCategory] = useState<string>(JOB_CATEGORIES[0]);
  const [frequency, setFrequency] = useState<Frequency>("daily");
  const [days, setDays] = useState<number[]>([]);
  const [dueTime, setDueTime] = useState("");
  const [turnOrder, setTurnOrder] = useState<string[]>([]);
  const [rotationEvery, setRotationEvery] = useState<RotationEvery>("due");
  const [reminders, setReminders] = useState<string[]>([]);
  const [newReminder, setNewReminder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggleDay(d: number) {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort(),
    );
  }

  const takingTurns = ownerId === TURNS;

  // Tap people in the order they take turns; tap again to take them out.
  function toggleTurn(id: string) {
    setTurnOrder((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function addReminder() {
    if (newReminder && !reminders.includes(newReminder)) {
      setReminders((prev) => [...prev, newReminder].sort());
    }
    setNewReminder("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Give the job a name.");
      return;
    }
    if (frequency === "custom" && days.length === 0) {
      setError("Pick at least one day.");
      return;
    }
    if (takingTurns && turnOrder.length < 2) {
      setError("Pick at least two people to take turns.");
      return;
    }
    setBusy(true);
    setError(null);

    const { data, error } = await supabase
      .from("jobs")
      .insert({
        household_id: householdId,
        title: title.trim(),
        description: description.trim() || null,
        owner_id: takingTurns ? null : ownerId || null,
        rotation: takingTurns ? turnOrder : [],
        rotation_every: rotationEvery,
        rotation_start: takingTurns ? todayISO() : null,
        category,
        frequency,
        days: frequency === "custom" ? days : [],
        due_time: dueTime || null,
        reminder_times: reminders,
        active: true,
      })
      .select()
      .single();

    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    onAdded(data as Job);
  }

  return (
    <form
      onSubmit={submit}
      className="mx-5 space-y-4 rounded-2xl border border-line bg-white p-4 shadow-card"
    >
      <div>
        <label className={labelClass} htmlFor="title">
          What&rsquo;s the job?
        </label>
        <input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
          placeholder="Feed the dog"
          autoFocus
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="desc">
          Any notes? <span className="font-normal text-ink-faint">(optional)</span>
        </label>
        <input
          id="desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
          placeholder="Half a scoop, fresh water"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} htmlFor="owner">
            Who does it?
          </label>
          <select
            id="owner"
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
            className={inputClass}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            <option value={TURNS}>Take turns</option>
            <option value="">In the pool, anyone can claim</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="category">
            Category
          </label>
          <select
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            {JOB_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {takingTurns && (
        <div className="space-y-3 rounded-xl bg-canvas p-3">
          <div>
            <span className={labelClass}>Who takes turns? Tap in order.</span>
            <div className="flex flex-wrap gap-2">
              {members.map((m) => {
                const pos = turnOrder.indexOf(m.id);
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => toggleTurn(m.id)}
                    aria-pressed={pos !== -1}
                    className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                      pos !== -1 ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-soft"
                    }`}
                  >
                    {pos !== -1 ? `${pos + 1}. ` : ""}
                    {m.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <span className={labelClass}>Next person&rsquo;s turn</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: "due", label: "Every time it's due" },
                  { value: "week", label: "Every week" },
                ] as { value: RotationEvery; label: string }[]
              ).map((o) => (
                <button
                  type="button"
                  key={o.value}
                  onClick={() => setRotationEvery(o.value)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${
                    rotationEvery === o.value
                      ? "border-ink bg-white text-ink"
                      : "border-line bg-white text-ink-soft"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          {turnOrder.length > 0 && (
            <p className="text-sm text-ink-soft">
              {members.find((m) => m.id === turnOrder[0])?.name} goes first, starting today.
            </p>
          )}
        </div>
      )}

      <div>
        <span className={labelClass}>How often?</span>
        <div className="grid grid-cols-2 gap-2">
          {FREQUENCIES.map((f) => (
            <button
              type="button"
              key={f.value}
              onClick={() => setFrequency(f.value)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                frequency === f.value
                  ? "border-ink bg-canvas text-ink"
                  : "border-line bg-white text-ink-soft"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {frequency === "custom" && (
        <div>
          <span className={labelClass}>On which days?</span>
          <div className="flex gap-1.5">
            {WEEKDAY_INITIAL.map((initial, d) => (
              <button
                type="button"
                key={d}
                onClick={() => toggleDay(d)}
                aria-pressed={days.includes(d)}
                className={`h-10 flex-1 rounded-lg border text-sm font-semibold transition-colors ${
                  days.includes(d)
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white text-ink-soft"
                }`}
              >
                {initial}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className={labelClass} htmlFor="dueTime">
          Done by <span className="font-normal text-ink-faint">(optional)</span>
        </label>
        <input
          id="dueTime"
          type="time"
          value={dueTime}
          onChange={(e) => setDueTime(e.target.value)}
          className={inputClass}
        />
      </div>

      <div>
        <span className={labelClass}>
          Reminders <span className="font-normal text-ink-faint">(optional)</span>
        </span>
        {reminders.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {reminders.map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => setReminders((prev) => prev.filter((x) => x !== r))}
                className="rounded-full bg-canvas px-3 py-1 text-sm font-medium text-ink"
              >
                {r} ✕
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <input
            type="time"
            value={newReminder}
            onChange={(e) => setNewReminder(e.target.value)}
            className={inputClass}
          />
          <button
            type="button"
            onClick={addReminder}
            className="shrink-0 rounded-xl border border-line px-4 font-medium text-ink-soft"
          >
            Add
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-3 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 rounded-xl border border-line py-3 font-medium text-ink-soft"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="flex-1 rounded-xl bg-ink py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Adding…" : "Add job"}
        </button>
      </div>
    </form>
  );
}
