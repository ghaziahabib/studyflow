"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/components/forms/use-action-form";
import { previewPlan, savePlan } from "@/lib/actions/plan";
import type { PlanPreview as Preview } from "@/lib/plan/preview";
import { PlanPreview } from "./plan-preview";

/**
 * "Generate my plan": asks the server for a preview, shows it, and saves it
 * only when the student clicks "Save plan". The batch id inside the preview
 * makes a repeated save a no-op, and the button is disabled while saving.
 */
export function GeneratePlanButton({
  goToTimetable = false,
  variant = "default",
}: {
  /** After saving, open the Timetable (used on the Dashboard). */
  goToTimetable?: boolean;
  variant?: "default" | "outline";
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [open, setOpen] = useState(false);
  const [generating, startGenerating] = useTransition();
  const { run: runSave, pending: saving } = useAction();
  // Set synchronously, so a fast double click can't send two saves before
  // React re-renders with `saving` = true. (The database would ignore the
  // second one anyway: same batch id.)
  const savingRef = useRef(false);

  function generate() {
    startGenerating(async () => {
      try {
        const result = await previewPlan();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setPreview(result.data ?? null);
        setOpen(true);
      } catch {
        toast.error("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  function save() {
    if (!preview || savingRef.current) return;
    savingRef.current = true;
    const payload = {
      batchId: preview.batchId,
      sessions: preview.days.flatMap((d) =>
        d.sessions.map((s) => ({ taskId: s.taskId, date: s.date, start: s.start, durationMinutes: s.durationMinutes })),
      ),
    };
    runSave(
      async () => {
        try {
          return await savePlan(payload);
        } finally {
          savingRef.current = false;
        }
      },
      () => {
        setOpen(false);
        setPreview(null);
        if (goToTimetable) router.push("/app/timetable");
      },
    );
  }

  const canSave = !!preview && (preview.sessionCount > 0 || preview.replacing > 0);

  return (
    <>
      <Button onClick={generate} disabled={generating} variant={variant}>
        {generating ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
        {generating ? "Planning…" : "Generate my plan"}
      </Button>

      <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="border-b p-5">
            <DialogTitle>Your plan</DialogTitle>
            <DialogDescription>
              Review it first. Nothing changes until you save.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto p-5">{preview && <PlanPreview preview={preview} />}</div>
          <DialogFooter className="border-t p-4">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={!canSave || saving}>
              {saving && <Loader2 className="animate-spin" aria-hidden />}
              {saving ? "Saving…" : "Save plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
