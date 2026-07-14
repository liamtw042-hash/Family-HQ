"use client";

import { useState } from "react";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/ui";
import { inputClass } from "@/components/AuthShell";
import { WEEKDAY_LONG } from "@/lib/constants";
import { weekday } from "@/lib/dates";
import { useDinner } from "@/lib/hooks";
import type { DinnerSlot } from "@/lib/types";

export default function DinnerPage() {
  const { household, members, isParent } = useHousehold();
  const { slots, save } = useDinner(household.id);
  const [editing, setEditing] = useState<number | null>(null);
  const tonight = weekday();

  return (
    <div>
      <PageHeader
        title="Dinner"
        subtitle={isParent ? "Tap a night to plan it." : "What's cooking this week."}
      />

      <ul className="space-y-2.5 px-5 pt-2">
        {slots.map((slot) => {
          const cook = members.find((m) => m.id === slot.cook_id) ?? null;
          const isTonight = slot.weekday === tonight;

          if (editing === slot.weekday) {
            return (
              <li key={slot.weekday}>
                <EditCard
                  slot={slot}
                  onCancel={() => setEditing(null)}
                  onSave={(wd, meal, cookId) => {
                    setEditing(null);
                    save(wd, meal.trim() || null, cookId);
                  }}
                  members={members}
                />
              </li>
            );
          }

          return (
            <li key={slot.weekday}>
              <button
                type="button"
                onClick={() => isParent && setEditing(slot.weekday)}
                disabled={!isParent}
                className={`flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-card transition-colors disabled:cursor-default ${
                  isTonight ? "border-accent ring-1 ring-accent" : "border-line"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                    {WEEKDAY_LONG[slot.weekday]}
                    {isTonight && (
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-white">
                        TONIGHT
                      </span>
                    )}
                  </p>
                  <p
                    className={`mt-1 font-semibold ${
                      slot.meal ? "text-ink" : "text-ink-faint"
                    }`}
                  >
                    {slot.meal || (isParent ? "Add a meal" : "Not planned")}
                  </p>
                </div>
                {cook ? (
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-sm text-ink-soft">{cook.name}</span>
                    <Avatar name={cook.name} color={cook.color} size="sm" />
                  </span>
                ) : (
                  <span className="shrink-0 text-sm text-ink-faint">No cook</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EditCard({
  slot,
  members,
  onSave,
  onCancel,
}: {
  slot: DinnerSlot;
  members: { id: string; name: string; color: string }[];
  onSave: (wd: number, meal: string, cookId: string | null) => void;
  onCancel: () => void;
}) {
  const [meal, setMeal] = useState(slot.meal ?? "");
  const [cookId, setCookId] = useState<string>(slot.cook_id ?? "");

  return (
    <div className="rounded-2xl border border-accent bg-white p-4 shadow-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
        {WEEKDAY_LONG[slot.weekday]}
      </p>
      <div className="mt-3 space-y-2.5">
        <input
          value={meal}
          onChange={(e) => setMeal(e.target.value)}
          className={inputClass}
          placeholder="What's for dinner?"
          aria-label="Meal"
          autoFocus
        />
        <select
          value={cookId}
          onChange={(e) => setCookId(e.target.value)}
          className={inputClass}
          aria-label="Who's cooking"
        >
          <option value="">No cook yet</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <div className="flex gap-3 pt-1">
          <button
            onClick={onCancel}
            className="flex-1 rounded-xl border border-line py-2.5 font-medium text-ink-soft"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(slot.weekday, meal, cookId || null)}
            className="flex-1 rounded-xl bg-accent py-2.5 font-semibold text-white"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
