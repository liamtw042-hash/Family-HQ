"use client";

import { useHousehold } from "@/components/household-context";
import { ParentHome } from "@/components/ParentHome";
import { KidToday } from "@/components/KidToday";

// A kid opens the app to do something; a parent opens it to know something.
// Two different jobs, two different screens.
export default function TodayPage() {
  const { isParent } = useHousehold();
  return isParent ? <ParentHome /> : <KidToday />;
}
