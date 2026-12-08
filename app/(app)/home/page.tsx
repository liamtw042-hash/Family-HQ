"use client";

import { useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { PageHeader } from "@/components/ui";
import {
  BinsTile,
  CalendarTile,
  DogTile,
  SolarTile,
  WeatherTile,
} from "@/components/home/tiles";
import { HomeSettingsSheet } from "@/components/home/HomeSettingsSheet";
import { useNow } from "@/lib/home-hooks";

/** The Home hub on a phone: weather, bins, the dog, solar and what's coming up. */
export default function HomePage() {
  const { household, members, isParent } = useHousehold();
  const now = useNow();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Home"
        subtitle={household.name}
        action={
          isParent ? (
            <button
              onClick={() => setSettingsOpen(true)}
              className="mt-1 shrink-0 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink"
            >
              Settings
            </button>
          ) : undefined
        }
      />

      <div className="space-y-3 px-5 pb-6 pt-2">
        <DogTile household={household} members={members} now={now} />
        <BinsTile household={household} now={now} />
        <CalendarTile now={now} isParent={isParent} />
        <SolarTile household={household} />
        <WeatherTile household={household} />

        <Link
          href="/kitchen"
          className="block w-full rounded-xl border border-line bg-white py-3 text-center font-medium text-ink-soft"
        >
          Open the kitchen screen
        </Link>
      </div>

      {settingsOpen && <HomeSettingsSheet onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
