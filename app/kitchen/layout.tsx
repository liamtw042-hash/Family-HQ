import type { Metadata } from "next";
import { HouseholdProvider } from "@/components/household-context";

export const metadata: Metadata = {
  title: "Family HQ · Kitchen",
};

// The kitchen screen: no tab bar, full width, made for an iPad on the wall.
export default function KitchenLayout({ children }: { children: React.ReactNode }) {
  return <HouseholdProvider>{children}</HouseholdProvider>;
}
