"use client";

import { useState } from "react";
import Link from "next/link";
import { TriangleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDelete } from "@/components/confirm-delete";
import { DurationInput, Field, FieldSet } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { createSession, deleteSession, updateSession } from "@/lib/actions/sessions";
import { toHHMM } from "@/lib/clock";
import { formatCalendarDate } from "@/lib/dates";
import { TASK_TYPES, type BlockedEvent, type StudySession, type Subject, type Task, type TaskType } from "@/lib/db/types";
import { SESSION_STATUS_LABELS, TASK_TYPE_LABELS } from "@/lib/labels";
import { describeConflicts, findConflicts } from "@/lib/plan/timetable";

type Draft = { date: string; start: string; durationMinutes: number };

/**
 * Add a manual session, or edit any session. Mount it with a `key` per
 * session so its state starts fresh each time it opens.
 */
export function SessionDialog({
  session,
  defaultDate,
  tasks,
  subjects,
  sessions,
  blocked,
  onClose,
}: {
  /** Edit this session; omit to add a manual one. */
  session?: StudySession;
  defaultDate: string;
  tasks: Task[];
  subjects: Subject[];
  /** Sessions currently loaded (the visible week), for the overlap warning. */
  sessions: StudySession[];
  blocked: BlockedEvent[];
  onClose: () => void;
}) {
  const isEdit = !!session;
  const usable = (t: Task) => t.status !== "done" || t.id === session?.task_id;
  const subjectsWithTasks = subjects.filter((s) => tasks.some((t) => t.subject_id === s.id && usable(t)));

  const [subjectId, setSubjectId] = useState(session?.subject_id ?? subjectsWithTasks[0]?.id ?? "");
  const subjectTasks = tasks.filter((t) => t.subject_id === subjectId && usable(t));
  const [taskId, setTaskId] = useState(session?.task_id ?? subjectTasks[0]?.id ?? "");
  const [type, setType] = useState<TaskType>(session?.type ?? subjectTasks[0]?.type ?? "other");
  const [draft, setDraft] = useState<Draft>({
    date: session?.date ?? defaultDate,
    start: session ? toHHMM(session.start_time) : "16:00",
    durationMinutes: session?.duration_minutes ?? 45,
  });

  const action = session ? updateSession.bind(null, session.id) : createSession;
  const { onSubmit, pending, errors } = useActionForm(action, { onSuccess: onClose });

  function pickTask(id: string) {
    setTaskId(id);
    const task = tasks.find((t) => t.id === id);
    if (task) setType(task.type);
  }

  function pickSubject(id: string) {
    setSubjectId(id);
    pickTask(tasks.find((t) => t.subject_id === id && usable(t))?.id ?? "");
  }

  // Re-read date/time/duration from the form on every change, for the live overlap check.
  function onFormChange(event: React.FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const hours = Number(data.get("dur_hours") || 0);
    const minutes = Number(data.get("dur_minutes") || 0);
    setDraft({
      date: String(data.get("date") ?? ""),
      start: String(data.get("start_time") ?? ""),
      durationMinutes: hours * 60 + minutes,
    });
  }

  const taskTitles = new Map(tasks.map((t) => [t.id, t.title]));
  const warning =
    draft.date && /^\d{2}:\d{2}$/.test(draft.start) && draft.durationMinutes > 0
      ? describeConflicts(
          findConflicts({ ...draft, id: session?.id }, sessions, blocked, (s) => {
            const other = sessions.find((x) => x.id === s.id);
            return (other && taskTitles.get(other.task_id)) ?? "another session";
          }),
        )
      : undefined;

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit session" : "Add a session"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? `${formatCalendarDate(session.date)} · ${session.source === "auto" ? "Planned by StudyFlow" : "Added by you"} · ${SESSION_STATUS_LABELS[session.status]}`
              : "Add study time yourself. StudyFlow plans around it and never moves it."}
          </DialogDescription>
        </DialogHeader>

        {subjectsWithTasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sessions belong to a task. Add one on{" "}
            <Link href="/app/tasks" className="font-medium text-primary underline-offset-4 hover:underline">
              Tasks &amp; Subjects
            </Link>{" "}
            first.
          </p>
        ) : (
          <form onSubmit={onSubmit} onChange={onFormChange} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Subject" htmlFor="session-subject">
                <NativeSelect id="session-subject" value={subjectId} onChange={(e) => pickSubject(e.target.value)}>
                  {subjectsWithTasks.map((s) => (
                    <NativeSelectOption key={s.id} value={s.id}>
                      {s.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Task" htmlFor="session-task" error={errors.task_id}>
                <NativeSelect
                  id="session-task"
                  name="task_id"
                  value={taskId}
                  onChange={(e) => pickTask(e.target.value)}
                  aria-invalid={!!errors.task_id || undefined}
                >
                  {subjectTasks.map((t) => (
                    <NativeSelectOption key={t.id} value={t.id}>
                      {t.title}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Date" htmlFor="session-date" error={errors.date}>
                <Input
                  id="session-date"
                  name="date"
                  type="date"
                  defaultValue={draft.date}
                  aria-invalid={!!errors.date || undefined}
                />
              </Field>
              <Field label="Start time" htmlFor="session-start" error={errors.start_time}>
                <Input
                  id="session-start"
                  name="start_time"
                  type="time"
                  step={300}
                  defaultValue={draft.start}
                  aria-invalid={!!errors.start_time || undefined}
                />
              </Field>
              <FieldSet legend="Duration" error={errors.dur_hours ?? errors.dur_minutes}>
                <DurationInput
                  hoursName="dur_hours"
                  minutesName="dur_minutes"
                  defaultMinutes={draft.durationMinutes}
                  maxHours={10}
                  invalid={!!(errors.dur_hours ?? errors.dur_minutes)}
                />
              </FieldSet>
              <Field label="Type" htmlFor="session-type" error={errors.type}>
                <NativeSelect
                  id="session-type"
                  name="type"
                  value={type}
                  onChange={(e) => setType(e.target.value as TaskType)}
                >
                  {TASK_TYPES.map((t) => (
                    <NativeSelectOption key={t} value={t}>
                      {TASK_TYPE_LABELS[t]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </div>

            {warning && (
              <p className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
                <TriangleExclamationPoint className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{warning} You can still save it.</span>
              </p>
            )}

            <div className="flex items-start gap-3 rounded-xl border p-3">
              <Checkbox
                id="session-fixed"
                name="is_fixed"
                // Editing a planned session pins it, so re-planning won't undo the change.
                defaultChecked={session ? session.is_fixed || session.source === "auto" : false}
                className="mt-0.5"
              />
              <div className="flex flex-col gap-1">
                <Label htmlFor="session-fixed">Fixed</Label>
                <p className="text-xs text-muted-foreground">
                  {session?.source === "auto"
                    ? "You're changing a session StudyFlow planned, so it's now fixed: re-planning won't move or overwrite it. Untick to let StudyFlow re-plan it."
                    : "StudyFlow never moves sessions you add yourself. Tick this for a time that can't change; it shows a lock."}
                </p>
              </div>
            </div>

            <Field label="Notes" htmlFor="session-notes" error={errors.notes}>
              <Textarea
                id="session-notes"
                name="notes"
                defaultValue={session?.notes ?? ""}
                placeholder="Optional: pages, questions, what to focus on…"
                maxLength={2000}
                rows={2}
              />
            </Field>

            <DialogFooter className="items-center sm:justify-between">
              {session ? (
                <ConfirmDelete
                  title="Delete this session?"
                  description="It will be removed from your timetable. This can't be undone."
                  action={deleteSession.bind(null, session.id)}
                  label="Delete session"
                  onDeleted={onClose}
                />
              ) : (
                <span />
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={pending}>
                    Cancel
                  </Button>
                </DialogClose>
                <SubmitButton pending={pending}>{isEdit ? "Save changes" : "Add session"}</SubmitButton>
              </div>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
