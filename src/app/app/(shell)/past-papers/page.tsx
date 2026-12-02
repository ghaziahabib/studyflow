import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Past Papers" };

export default function PastPapersPage() {
  return (
    <>
      <PageHeader title="Past Papers" description="Practise with past papers and track your scores." />
      <ComingSoon
        icon={FileText}
        title="Past Papers"
        description="Log past paper attempts and watch your scores improve."
        planned={[
          "Record past paper attempts per subject and component",
          "Track marks and grade trends over time",
          "Schedule past papers into your revision plan",
        ]}
      />
    </>
  );
}
