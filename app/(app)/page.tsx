"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useHousehold } from "@/components/household-context";
import { ParentHome } from "@/components/ParentHome";
import { KidToday } from "@/components/KidToday";

// A kid opens the app to do something; a parent opens it to know something.
// Two different jobs, two different screens. The kitchen iPad gets its own.
export default function TodayPage() {
  const { isParent, isKitchen } = useHousehold();
  const router = useRouter();

  useEffect(() => {
    if (isKitchen) router.replace("/kitchen");
  }, [isKitchen, router]);

  if (isKitchen) return null;
  return isParent ? <ParentHome /> : <KidToday />;
}
