import type { Metadata } from "next";
import { LayoutDashboard } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your study week at a glance." />
      <ComingSoon
        icon={LayoutDashboard}
        title="Dashboard"
        description="A single view of what to study today and how your plan is going."
        planned={[
          "See today's sessions and what's due next",
          "Track hours studied and sessions completed vs missed",
          "Follow progress per subject with charts",
        ]}
      />
    </>
  );
}
