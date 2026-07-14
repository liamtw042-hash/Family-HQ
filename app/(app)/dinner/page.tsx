"use client";

import { useState } from "react";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/ui";
import { inputClass } from "@/components/AuthShell";
import { WEEKDAY_LONG } from "@/lib/constants";
import { weekday } from "@/lib/dates";
import { useDinner } from "@/lib/hooks";
import type { DinnerSlot, Profile } from "@/lib/types";

export default function DinnerPage() {
  const { household, members, profile, isParent } = useHousehold();
  const { slots, save, saveIngredients, addToShopping } = useDinner(household.id);
  const [editing, setEditing] = useState<number | null>(null);
  const [editingIngredients, setEditingIngredients] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ wd: number; text: string } | null>(null);
  const tonight = weekday();

  async function onAddToShopping(slot: DinnerSlot) {
    const added = await addToShopping(slot, profile.id);
    setFlash({
      wd: slot.weekday,
      text:
        added === 0
          ? "Already on the list."
          : `Added ${added} to shopping.`,
    });
  }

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
          const isCook = slot.cook_id === profile.id;
          const canEditIngredients = isParent || isCook;
          const ingredients = slot.ingredients ?? [];

          if (editing === slot.weekday) {
            return (
              <li key={slot.weekday}>
                <EditCard
                  slot={slot}
                  members={members}
                  onCancel={() => setEditing(null)}
                  onSave={(wd, meal, cookId) => {
                    setEditing(null);
                    save(wd, meal.trim() || null, cookId);
                  }}
                />
              </li>
            );
          }

          if (editingIngredients === slot.weekday) {
            return (
              <li key={slot.weekday}>
                <IngredientEditor
                  slot={slot}
                  onCancel={() => setEditingIngredients(null)}
                  onSave={(wd, list) => {
                    setEditingIngredients(null);
                    saveIngredients(wd, list);
                  }}
                />
              </li>
            );
          }

          return (
            <li key={slot.weekday}>
              <div
                className={`rounded-2xl border bg-white p-4 shadow-card ${
                  isTonight ? "border-ink ring-1 ring-ink" : "border-line"
                }`}
              >
                <button
                  type="button"
                  onClick={() => isParent && setEditing(slot.weekday)}
                  disabled={!isParent}
                  className="flex w-full items-center gap-3 text-left disabled:cursor-default"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                      {WEEKDAY_LONG[slot.weekday]}
                      {isTonight && (
                        <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white">
                          TONIGHT
                        </span>
                      )}
                    </p>
                    <p className={`mt-1 font-semibold ${slot.meal ? "text-ink" : "text-ink-faint"}`}>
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

                {ingredients.length > 0 && (
                  <ul className="mt-2.5 space-y-0.5">
                    {ingredients.map((item, i) => (
                      <li key={i} className="text-sm text-ink-soft">
                        {item}
                      </li>
                    ))}
                  </ul>
                )}

                {canEditIngredients && (
                  <div className="mt-3 flex gap-2 border-t border-line pt-3">
                    <button
                      onClick={() => setEditingIngredients(slot.weekday)}
                      className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-soft"
                    >
                      {ingredients.length > 0 ? "Ingredients" : "Add ingredients"}
                    </button>
                    {ingredients.length > 0 && (
                      <button
                        onClick={() => onAddToShopping(slot)}
                        className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white"
                      >
                        Add to shopping
                      </button>
                    )}
                  </div>
                )}

                {flash?.wd === slot.weekday && (
                  <p className="mt-2 text-sm text-ink-soft">{flash.text}</p>
                )}
              </div>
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
  members: Profile[];
  onSave: (wd: number, meal: string, cookId: string | null) => void;
  onCancel: () => void;
}) {
  const [meal, setMeal] = useState(slot.meal ?? "");
  const [cookId, setCookId] = useState<string>(slot.cook_id ?? "");

  return (
    <div className="rounded-2xl border border-ink bg-white p-4 shadow-card">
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
            className="flex-1 rounded-xl bg-ink py-2.5 font-semibold text-white"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function IngredientEditor({
  slot,
  onSave,
  onCancel,
}: {
  slot: DinnerSlot;
  onSave: (wd: number, ingredients: string[]) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState((slot.ingredients ?? []).join("\n"));

  return (
    <div className="rounded-2xl border border-ink bg-white p-4 shadow-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
        {WEEKDAY_LONG[slot.weekday]} · what it needs
      </p>
      <div className="mt-3 space-y-2.5">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className={`${inputClass} resize-none`}
          placeholder={"One per line\n500g mince\nJar of passata\nSpaghetti"}
          aria-label="Ingredients, one per line"
          autoFocus
        />
        <div className="flex gap-3 pt-1">
          <button
            onClick={onCancel}
            className="flex-1 rounded-xl border border-line py-2.5 font-medium text-ink-soft"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              onSave(
                slot.weekday,
                text
                  .split("\n")
                  .map((l) => l.trim())
                  .filter(Boolean),
              )
            }
            className="flex-1 rounded-xl bg-ink py-2.5 font-semibold text-white"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
