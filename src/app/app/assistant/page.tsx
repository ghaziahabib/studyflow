import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Assistant" };

export default function AssistantPage() {
  return (
    <>
      <PageHeader title="Assistant" description="Ask about your plan in plain English." />
      <ComingSoon
        icon={Sparkles}
        title="AI Assistant"
        description="An assistant that explains your plan and helps you add tasks."
        planned={[
          "Type things like \"Physics worksheet due Friday, about 2 hours\" and confirm before it's saved",
          "Ask why a session was scheduled when it was",
          "Get explanations based on your real plan data",
        ]}
      />
    </>
  );
}
