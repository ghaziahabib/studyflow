import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Tasks & Subjects" };

export default function TasksSubjectsPage() {
  return (
    <>
      <PageHeader title="Tasks & Subjects" description="Everything you need to get done, in one place." />
      <ComingSoon
        icon={ListChecks}
        title="Tasks & Subjects"
        description="Add your subjects, assignments, exams and deadlines."
        planned={[
          "Add subjects (O Level, AS or A Level)",
          "Add assignments and exams with deadlines, estimated hours and difficulty",
          "Edit, complete or remove tasks",
        ]}
      />
    </>
  );
}
