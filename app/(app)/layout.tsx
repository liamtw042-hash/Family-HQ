import { HouseholdProvider } from "@/components/household-context";
import { TabBar } from "@/components/TabBar";
import { InstallBanner } from "@/components/InstallBanner";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <HouseholdProvider>
      <InstallBanner />
      <div className="mx-auto min-h-screen max-w-app pb-24">{children}</div>
      <TabBar />
    </HouseholdProvider>
  );
}
