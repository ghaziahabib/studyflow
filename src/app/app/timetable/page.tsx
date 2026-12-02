import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Timetable" };

export default function TimetablePage() {
  return (
    <>
      <PageHeader title="Timetable" description="Your study plan, built around your week." />
      <ComingSoon
        icon={CalendarDays}
        title="Timetable"
        description="A flexible weekly timetable generated from your tasks."
        planned={[
          "Generate a plan that prioritises by urgency and splits big tasks into sessions",
          "Keep buffer time free for surprises",
          "Mark sessions done or missed and reschedule automatically",
        ]}
      />
    </>
  );
}
