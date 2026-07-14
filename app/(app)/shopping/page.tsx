"use client";

import { useMemo, useState } from "react";
import { useHousehold } from "@/components/household-context";
import { PageHeader, EmptyState } from "@/components/ui";
import { inputClass } from "@/components/AuthShell";
import { SHOPPING_CATEGORIES } from "@/lib/constants";
import { useShopping } from "@/lib/hooks";

export default function ShoppingPage() {
  const { household, profile, members } = useHousehold();
  const { items, unchecked, checked, loaded, add, toggle, clearChecked } = useShopping(
    household.id,
    profile.id,
  );
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Other");

  function memberName(id: string | null) {
    if (id === profile.id) return "you";
    return members.find((m) => m.id === id)?.name ?? "someone";
  }

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setName("");
    await add(trimmed, category);
  }

  // Group unchecked items into aisles, in shopping order.
  const grouped = useMemo(
    () =>
      SHOPPING_CATEGORIES.map((cat) => ({
        category: cat,
        items: unchecked.filter((i) => i.category === cat),
      })).filter((g) => g.items.length > 0),
    [unchecked],
  );

  return (
    <div>
      <PageHeader title="Shopping" subtitle="What do we need?" />

      <form onSubmit={addItem} className="px-5 pb-1">
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            placeholder="Add something…"
            aria-label="Item name"
            enterKeyHint="done"
          />
          <button
            type="submit"
            className="shrink-0 rounded-xl bg-ink px-5 font-semibold text-white disabled:opacity-50"
            disabled={!name.trim()}
          >
            Add
          </button>
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Aisle"
          className={`${inputClass} mt-2`}
        >
          {SHOPPING_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </form>

      {loaded && items.length === 0 && (
        <EmptyState
          title="The list is empty"
          body="Add the first thing you need in the box above — milk, bread, whatever's run out."
        />
      )}

      <div className="pt-3">
        {grouped.map((group) => (
          <section key={group.category} className="mb-4">
            <h2 className="px-5 pb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
              {group.category}
            </h2>
            <ul className="space-y-2 px-5">
              {group.items.map((item) => (
                <li key={item.id}>
                  <button
                    onClick={() => toggle(item)}
                    className="flex w-full items-center gap-3.5 rounded-xl border border-line bg-white p-3.5 text-left shadow-card"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#D3D7DD]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.name}</span>
                      <span className="block truncate text-xs text-ink-faint">
                        {item.for_meal
                          ? `for ${item.for_meal}`
                          : `${memberName(item.added_by)} added this`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {checked.length > 0 && (
        <section className="mt-2 border-t border-line pt-4">
          <div className="flex items-center justify-between px-5 pb-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
              In the trolley ({checked.length})
            </h2>
            <button
              onClick={clearChecked}
              className="text-sm font-semibold text-ink"
            >
              Clear
            </button>
          </div>
          <ul className="space-y-2 px-5">
            {checked.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => toggle(item)}
                  className="flex w-full items-center gap-3.5 rounded-xl bg-canvas p-3.5 text-left"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M5 12.5 10 17.5 19 7"
                        stroke="#fff"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink-faint line-through">
                    {item.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
