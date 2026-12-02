"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { DurationInput, Field, FieldSet, PillRadioGroup } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { createTask, updateTask } from "@/lib/actions/tasks";
import { TASK_STATUSES, TASK_TYPES, type Subject, type Task } from "@/lib/db/types";
import { TASK_STATUS_LABELS, TASK_TYPE_LABELS } from "@/lib/labels";

const DIFFICULTY = [
  { value: "1", label: "1", title: "Very easy" },
  { value: "2", label: "2", title: "Easy" },
  { value: "3", label: "3", title: "Medium" },
  { value: "4", label: "4", title: "Hard" },
  { value: "5", label: "5", title: "Very hard" },
];

const CONFIDENCE = [
  { value: "", label: "Not sure" },
  { value: "1", label: "1", title: "Not confident" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: "5", title: "Very confident" },
];

const PRIORITY = [
  { value: "-2", label: "−2", title: "Much lower priority" },
  { value: "-1", label: "−1", title: "Lower priority" },
  { value: "0", label: "Normal" },
  { value: "1", label: "+1", title: "Higher priority" },
  { value: "2", label: "+2", title: "Much higher priority" },
];

export function TaskDialog({
  task,
  subjects,
  defaultSubjectId,
  trigger,
}: {
  /** Edit this task; omit to create one. */
  task?: Task;
  subjects: Subject[];
  defaultSubjectId?: string;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const action = task ? updateTask.bind(null, task.id) : createTask;
  const { onSubmit, pending, errors, setErrors } = useActionForm(action, { onSuccess: () => setOpen(false) });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) setErrors({});
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{task ? "Edit task" : "Add a task"}</DialogTitle>
          <DialogDescription>
            Assignments, exam prep, revision or past papers. Your estimates help StudyFlow plan your week.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field label="Title" htmlFor="task-title" error={errors.title}>
            <Input
              id="task-title"
              name="title"
              defaultValue={task?.title}
              placeholder="e.g. Kinematics worksheet"
              maxLength={200}
              aria-invalid={!!errors.title || undefined}
              autoFocus
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subject" htmlFor="task-subject" error={errors.subject_id}>
              <NativeSelect
                id="task-subject"
                name="subject_id"
                defaultValue={task?.subject_id ?? defaultSubjectId ?? subjects[0]?.id ?? ""}
                aria-invalid={!!errors.subject_id || undefined}
              >
                {subjects.map((s) => (
                  <NativeSelectOption key={s.id} value={s.id}>
                    {s.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Type" htmlFor="task-type" error={errors.type}>
              <NativeSelect id="task-type" name="type" defaultValue={task?.type ?? "assignment"}>
                {TASK_TYPES.map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {TASK_TYPE_LABELS[t]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field
              label="Deadline"
              htmlFor="task-deadline"
              error={errors.deadline}
              hint="For exam prep, use the exam date."
            >
              <Input
                id="task-deadline"
                name="deadline"
                type="date"
                defaultValue={task?.deadline}
                aria-invalid={!!errors.deadline || undefined}
              />
            </Field>
            <FieldSet legend="Estimated time" error={errors.est_hours ?? errors.est_minutes} hint="Total time still to spend.">
              <DurationInput
                hoursName="est_hours"
                minutesName="est_minutes"
                defaultMinutes={task?.estimated_minutes}
                maxHours={100}
                invalid={!!(errors.est_hours ?? errors.est_minutes)}
              />
            </FieldSet>
          </div>

          <FieldSet legend="Difficulty" error={errors.difficulty} hint="1 = very easy, 5 = very hard">
            <PillRadioGroup name="difficulty" options={DIFFICULTY} defaultValue={String(task?.difficulty ?? 3)} />
          </FieldSet>
          <FieldSet legend="How confident are you with this?" error={errors.confidence}>
            <PillRadioGroup
              name="confidence"
              options={CONFIDENCE}
              defaultValue={task?.confidence == null ? "" : String(task.confidence)}
            />
          </FieldSet>
          <FieldSet
            legend="Priority boost"
            error={errors.priority_boost}
            hint="Your own nudge on top of deadline-based priority."
          >
            <PillRadioGroup
              name="priority_boost"
              options={PRIORITY}
              defaultValue={String(task?.priority_boost ?? 0)}
            />
          </FieldSet>

          {task && (
            <Field label="Status" htmlFor="task-status" error={errors.status}>
              <NativeSelect id="task-status" name="status" defaultValue={task.status}>
                {TASK_STATUSES.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {TASK_STATUS_LABELS[s]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}

          <Field label="Notes" htmlFor="task-notes" error={errors.notes}>
            <Textarea
              id="task-notes"
              name="notes"
              defaultValue={task?.notes ?? ""}
              placeholder="Optional: chapters, question numbers, teacher's instructions…"
              maxLength={2000}
              rows={3}
            />
          </Field>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <SubmitButton pending={pending}>{task ? "Save changes" : "Add task"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
