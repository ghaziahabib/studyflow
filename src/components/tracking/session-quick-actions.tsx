"use client";

import { useState, useTransition } from "react";
import { Check, Contrast, Loader2, X } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/forms/fields";
import { setTaskStatus } from "@/lib/actions/tasks";
import { addEstimatedTime, markSession, setTaskConfidence, type MarkOutcome } from "@/lib/actions/tracking";
import type { ActionResult } from "@/lib/actions/result";
import type { SessionStatus, StudySession } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { cn } from "@/lib/utils";

type Session = Pick<StudySession, "id" | "status" | "duration_minutes" | "actual_minutes">;

const ACTIONS = [
  { status: "completed", label: "Done", icon: Check, active: "border-emerald-600 bg-emerald-600 text-white" },
  { status: "partial", label: "Partly", icon: Contrast, active: "border-amber-500 bg-amber-500 text-white" },
  { status: "missed", label: "Missed", icon: X, active: "border-destructive bg-destructive text-white" },
] as const;

/**
 * Done / Partly / Missed for a session that has started. Every mark can be
 * undone from its toast. After "Done" it asks how confident the student feels;
 * when a task reaches its estimate it asks whether the task is finished.
 */
export function SessionQuickActions({
  session,
  taskTitle,
  size = "compact",
}: {
  session: Session;
  taskTitle: string;
  size?: "compact" | "comfortable";
}) {
  const [pending, startTransition] = useTransition();
  const [partialOpen, setPartialOpen] = useState(false);
  const [followUp, setFollowUp] = useState<{ outcome: MarkOutcome; askConfidence: boolean } | null>(null);

  function mark(status: SessionStatus, extra: { actualMinutes?: number; note?: string } = {}, onDone?: () => void) {
    startTransition(async () => {
      const result = await call(() => markSession({ id: session.id, status, ...extra }));
      if (!result?.ok || !result.data) return;
      const outcome = result.data;
      toast.success(result.message, {
        action: { label: "Undo", onClick: () => undo(outcome) },
        duration: 6000,
      });
      onDone?.();
      if (status === "completed" || outcome.reachedEstimate) {
        setFollowUp({ outcome, askConfidence: status === "completed" });
      }
    });
  }

  function undo(outcome: MarkOutcome) {
    startTransition(async () => {
      const result = await call(() =>
        markSession({ id: session.id, status: outcome.previous_status, actualMinutes: outcome.previous_actual }),
      );
      if (result?.ok) toast.success("Undone.");
    });
  }

  return (
    <>
      <div
        className={cn("flex gap-1", size === "comfortable" && "flex-wrap")}
        role="group"
        aria-label={`Mark “${taskTitle}”`}
      >
        {ACTIONS.map((a) => {
          const isActive = session.status === a.status;
          return (
            <button
              key={a.status}
              type="button"
              disabled={pending}
              aria-pressed={isActive}
              title={a.status === "partial" ? "Partly done: log the minutes you studied" : `Mark ${a.label.toLowerCase()}`}
              onClick={() => (a.status === "partial" ? setPartialOpen(true) : !isActive && mark(a.status))}
              className={cn(
                "inline-flex items-center justify-center gap-1 rounded-md border bg-background font-medium transition-colors hover:bg-muted disabled:opacity-50",
                size === "compact" ? "size-6 text-[11px]" : "h-7 px-2 text-xs",
                isActive && a.active,
                isActive && "hover:opacity-90",
              )}
            >
              {pending && isActive ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <a.icon className="size-3" aria-hidden />}
              <span className={cn(size === "compact" && "sr-only")}>{a.label}</span>
            </button>
          );
        })}
      </div>

      {partialOpen && (
        <PartialDialog
          session={session}
          taskTitle={taskTitle}
          pending={pending}
          onCancel={() => setPartialOpen(false)}
          onSubmit={(actualMinutes, note) => mark("partial", { actualMinutes, note }, () => setPartialOpen(false))}
        />
      )}
      {followUp && (
        <FollowUpDialog
          outcome={followUp.outcome}
          askConfidence={followUp.askConfidence}
          onClose={() => setFollowUp(null)}
        />
      )}
    </>
  );
}

/** Runs an action, turning thrown errors and failures into error toasts. */
async function call<T>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T> | null> {
  try {
    const result = await action();
    if (!result.ok) toast.error(result.error);
    return result;
  } catch {
    toast.error("Something went wrong. Check your connection and try again.");
    return null;
  }
}

function PartialDialog({
  session,
  taskTitle,
  pending,
  onCancel,
  onSubmit,
}: {
  session: Session;
  taskTitle: string;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (minutes: number, note: string) => void;
}) {
  const initial = session.actual_minutes ?? Math.max(5, Math.floor(session.duration_minutes / 2 / 5) * 5);
  const [minutes, setMinutes] = useState(String(initial));
  const [note, setNote] = useState("");
  const value = Number(minutes);
  const error =
    minutes === "" || !Number.isInteger(value) || value < 1 || value > session.duration_minutes
      ? `Enter a number from 1 to ${session.duration_minutes}.`
      : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Partly done</DialogTitle>
          <DialogDescription>
            How long did you study “{taskTitle}”? The session was {formatMinutes(session.duration_minutes)}.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!error) onSubmit(value, note);
          }}
        >
          <Field label="Minutes studied" htmlFor="partial-minutes" error={minutes !== "" ? error : undefined}>
            <Input
              id="partial-minutes"
              type="number"
              inputMode="numeric"
              min={1}
              max={session.duration_minutes}
              step={5}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="w-32"
              autoFocus
              aria-invalid={!!error || undefined}
            />
          </Field>
          <Field label="Note (optional)" htmlFor="partial-note" hint="e.g. what's left, or what got in the way.">
            <Textarea id="partial-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !!error}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const MORE_TIME = [30, 60, 120];

/** After a session: "How confident do you feel now?" and, at the estimate, "Is this task done?". */
function FollowUpDialog({
  outcome,
  askConfidence,
  onClose,
}: {
  outcome: MarkOutcome;
  askConfidence: boolean;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [confidenceDone, setConfidenceDone] = useState(!askConfidence);
  const [doneAnswered, setDoneAnswered] = useState(!outcome.reachedEstimate);
  const [needsMore, setNeedsMore] = useState(false);
  const [custom, setCustom] = useState("");

  function run(action: () => Promise<ActionResult>, after: () => void) {
    startTransition(async () => {
      const result = await call(action);
      if (result?.ok) {
        toast.success(result.message);
        after();
      }
    });
  }

  const finish = (next: { confidence?: boolean; done?: boolean }) => {
    const c = next.confidence ?? confidenceDone;
    const d = next.done ?? doneAnswered;
    if (c && d) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{askConfidence ? "Session done" : "Task check"}</DialogTitle>
          <DialogDescription>{outcome.task_title}</DialogDescription>
        </DialogHeader>

        {!confidenceDone && (
          <section className="flex flex-col gap-2" aria-labelledby="confidence-q">
            <p id="confidence-q" className="text-sm font-medium">
              How confident do you feel about this now?
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <Button
                  key={n}
                  variant={outcome.confidence === n ? "default" : "outline"}
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => setTaskConfidence({ taskId: outcome.task_id, confidence: n }),
                      () => {
                        setConfidenceDone(true);
                        finish({ confidence: true });
                      },
                    )
                  }
                  title={n === 1 ? "Not confident" : n === 5 ? "Very confident" : undefined}
                >
                  {n}
                </Button>
              ))}
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => {
                  setConfidenceDone(true);
                  finish({ confidence: true });
                }}
              >
                Skip
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">1 = not confident, 5 = very confident. Lower confidence gets more priority.</p>
          </section>
        )}

        {!doneAnswered && (
          <section className="flex flex-col gap-2 rounded-xl border p-3" aria-labelledby="done-q">
            <p id="done-q" className="text-sm font-medium">
              Is this task done?
            </p>
            <p className="text-xs text-muted-foreground">
              You&apos;ve spent {formatMinutes(outcome.minutes_completed)}, which reaches its estimate of{" "}
              {formatMinutes(outcome.estimated_minutes)}.
            </p>
            {!needsMore ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => setTaskStatus(outcome.task_id, "done"),
                      () => {
                        setDoneAnswered(true);
                        finish({ done: true });
                      },
                    )
                  }
                >
                  Yes, it&apos;s done
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => setNeedsMore(true)}>
                  No, I need more time
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-xs">How much more time does it need?</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {MORE_TIME.map((m) => (
                    <Button
                      key={m}
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => addEstimatedTime({ taskId: outcome.task_id, minutes: m }),
                          () => {
                            setDoneAnswered(true);
                            finish({ done: true });
                          },
                        )
                      }
                    >
                      +{formatMinutes(m)}
                    </Button>
                  ))}
                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const m = Number(custom);
                      if (!Number.isInteger(m) || m < 5) return toast.error("Enter at least 5 minutes.");
                      run(
                        () => addEstimatedTime({ taskId: outcome.task_id, minutes: m }),
                        () => {
                          setDoneAnswered(true);
                          finish({ done: true });
                        },
                      );
                    }}
                  >
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={5}
                      step={5}
                      placeholder="min"
                      value={custom}
                      onChange={(e) => setCustom(e.target.value)}
                      className="h-8 w-20"
                      aria-label="Extra minutes"
                    />
                    <Button size="sm" type="submit" disabled={pending}>
                      Add
                    </Button>
                  </form>
                </div>
              </div>
            )}
          </section>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
