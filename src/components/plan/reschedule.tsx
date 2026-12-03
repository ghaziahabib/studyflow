"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowRight, CalendarX2, Info, Loader2, Lock, RefreshCw } from "lucide-react";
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
import { applyReschedule, previewReschedule } from "@/lib/actions/reschedule";
import { formatCalendarDate } from "@/lib/dates";
import { formatMinutes } from "@/lib/duration";
import { unmarkedNotice } from "@/lib/plan/preview";
import type { RescheduleView } from "@/lib/plan/reschedule-view";
import { cn } from "@/lib/utils";
import { ProblemList } from "./plan-preview";

/** Loads a reschedule preview and shows it in a dialog. Shared by the banner and "I can't study today". */
function useReschedulePreview() {
  const [view, setView] = useState<RescheduleView | null>(null);
  const [loading, startLoading] = useTransition();

  function open(options: { cantStudyToday?: boolean } = {}) {
    startLoading(async () => {
      try {
        const result = await previewReschedule(options);
        if (!result.ok) toast.error(result.error);
        else setView(result.data ?? null);
      } catch {
        toast.error("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  const dialog = view && <RescheduleDialog view={view} onClose={() => setView(null)} />;
  return { open, loading, dialog };
}

/** "Your plan needs adjusting": shown when sessions were missed or no longer fit the week. */
export function AdjustPlanBanner({ summary }: { summary: string }) {
  const { open, loading, dialog } = useReschedulePreview();
  return (
    <section
      aria-label="Your plan needs adjusting"
      className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:flex-row sm:items-center"
    >
      <RefreshCw className="size-5 shrink-0 text-amber-700" aria-hidden />
      <div className="flex-1">
        <p className="font-semibold">Your plan needs adjusting</p>
        <p className="text-sm text-amber-900">
          You have {summary}. StudyFlow can fit the work back in without touching your fixed sessions.
        </p>
      </div>
      <Button onClick={() => open()} disabled={loading} className="shrink-0">
        {loading && <Loader2 className="animate-spin" aria-hidden />}
        Review changes
      </Button>
      {dialog}
    </section>
  );
}

/** Blocks the rest of today and re-plans, through the same preview. */
export function CantStudyTodayButton({ className }: { className?: string }) {
  const { open, loading, dialog } = useReschedulePreview();
  return (
    <>
      <Button variant="outline" onClick={() => open({ cantStudyToday: true })} disabled={loading} className={className}>
        {loading ? <Loader2 className="animate-spin" aria-hidden /> : <CalendarX2 aria-hidden />}I can&apos;t study
        today
      </Button>
      {dialog}
    </>
  );
}

function RescheduleDialog({ view, onClose }: { view: RescheduleView; onClose: () => void }) {
  const { run, pending } = useAction();
  const applying = useRef(false); // blocks a double click before React re-renders

  function apply() {
    if (applying.current) return;
    applying.current = true;
    const payload = {
      batchId: view.batchId,
      add: view.added.map((s) => ({
        taskId: s.taskId,
        date: s.date,
        start: s.start,
        durationMinutes: s.durationMinutes,
      })),
      move: view.moved.map((m) => ({
        id: m.sessionId,
        date: m.to.date,
        start: m.to.start,
        durationMinutes: m.to.durationMinutes,
      })),
      remove: view.removed.map((r) => r.sessionId),
      handled: view.handledIds,
      blockToday: view.blockToday !== null,
    };
    run(async () => {
      try {
        return await applyReschedule(payload);
      } finally {
        applying.current = false;
      }
    }, onClose);
  }

  const changes = view.added.length + view.moved.length + view.removed.length;
  const applyLabel = view.blockToday
    ? changes > 0
      ? "Block today and apply"
      : "Block the rest of today"
    : view.isNoOp
      ? "OK, clear the alert"
      : "Apply changes";

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b p-5">
          <DialogTitle>{view.blockToday ? "Take today off" : "Adjust your plan"}</DialogTitle>
          <DialogDescription>Review the changes. Nothing changes until you apply them.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {view.blockToday && (
            <Notice>
              The rest of today (from {view.blockToday.start}) will be blocked as “Can&apos;t study today”.
              {[...view.moved.map((m) => m.from), ...view.removed].some((s) => s.date === view.blockToday?.date)
                ? " Today's remaining flexible sessions come off today (see below)."
                : " Nothing else is planned for the rest of today."}
            </Notice>
          )}
          <p className="rounded-xl bg-muted/60 p-4 text-sm leading-relaxed">{view.explanation}</p>
          {view.unmarkedCount > 0 && <Notice>{unmarkedNotice(view.unmarkedCount)}</Notice>}

          <ProblemList problems={view.problems} title="Some work no longer fits before its deadline" />

          {view.moved.length > 0 && (
            <ChangeGroup title={`Moved (${view.moved.length})`}>
              {view.moved.map((m) => (
                <ChangeRow key={m.sessionId} colour={m.colour} title={m.taskTitle} subject={m.subjectName}>
                  <span className="text-muted-foreground line-through decoration-muted-foreground/60">
                    {when(m.from)}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="moves to" />
                  <span className="font-medium">{when(m.to)}</span>
                </ChangeRow>
              ))}
            </ChangeGroup>
          )}
          {view.added.length > 0 && (
            <ChangeGroup title={`Added (${view.added.length})`}>
              {view.added.map((s) => (
                <ChangeRow
                  key={`${s.taskId}-${s.date}-${s.start}`}
                  colour={s.colour}
                  title={s.taskTitle}
                  subject={s.subjectName}
                >
                  <span className="font-medium">{when(s)}</span>
                  <span className="text-xs text-muted-foreground">· {s.reason}</span>
                </ChangeRow>
              ))}
            </ChangeGroup>
          )}
          {view.removed.length > 0 && (
            <ChangeGroup title={`Removed (${view.removed.length})`}>
              {view.removed.map((r) => (
                <ChangeRow key={r.sessionId} colour={r.colour} title={r.taskTitle} subject={r.subjectName}>
                  <span className="text-muted-foreground line-through">{when(r)}</span>
                </ChangeRow>
              ))}
            </ChangeGroup>
          )}
          {changes > 0 && view.unchanged > 0 && (
            <p className="text-sm text-muted-foreground">
              {view.unchanged} other planned session{view.unchanged === 1 ? " stays" : "s stay"} exactly where{" "}
              {view.unchanged === 1 ? "it is" : "they are"}.
            </p>
          )}

          {view.stuck.length > 0 && (
            <ChangeGroup title="Fixed or manual sessions in blocked time">
              <p className="text-xs text-muted-foreground">
                StudyFlow never moves these. Edit or delete them on the Timetable if they can&apos;t happen.
              </p>
              {view.stuck.map((s) => (
                <ChangeRow key={s.sessionId} colour={s.colour} title={s.taskTitle} subject={s.subjectName}>
                  <Lock className="size-3 text-muted-foreground" aria-hidden />
                  <span>{when(s)}</span>
                  <span className="text-xs text-muted-foreground">· clashes with {s.reason}</span>
                </ChangeRow>
              ))}
            </ChangeGroup>
          )}
        </div>

        <DialogFooter className="border-t p-4">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {pending ? "Applying…" : applyLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function when(t: { date: string; start: string; end: string; durationMinutes: number }) {
  return `${formatCalendarDate(t.date, { year: false })} ${t.start}–${t.end} (${formatMinutes(t.durationMinutes)})`;
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function ChangeGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function ChangeRow({
  colour,
  title,
  subject,
  children,
}: {
  colour: string;
  title: string;
  subject: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-3 text-sm")} style={{ borderLeft: `4px solid ${colour}` }}>
      <p className="font-medium">
        {title} <span className="font-normal text-muted-foreground">· {subject}</span>
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">{children}</p>
    </div>
  );
}
