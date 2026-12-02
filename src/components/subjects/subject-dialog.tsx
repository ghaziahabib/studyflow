"use client";

import { useState } from "react";
import { Check } from "lucide-react";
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
import { Field, FieldSet } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { createSubject, updateSubject } from "@/lib/actions/subjects";
import { LEVELS, type Level, type Subject } from "@/lib/db/types";
import { LEVEL_LABELS, SUBJECT_COLOURS } from "@/lib/labels";

export function SubjectDialog({
  subject,
  preset,
  defaultLevel,
  defaultColour,
  trigger,
}: {
  /** Edit this subject; omit to create one. */
  subject?: Subject;
  /** Prefill for quick-add suggestions. */
  preset?: { name: string; code: string };
  defaultLevel?: Level | null;
  defaultColour?: string;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const action = subject ? updateSubject.bind(null, subject.id) : createSubject;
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{subject ? "Edit subject" : "Add a subject"}</DialogTitle>
          <DialogDescription>
            {subject ? "Update this subject's details." : "Add a subject you're studying this year."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field label="Subject name" htmlFor="subject-name" error={errors.name}>
            <Input
              id="subject-name"
              name="name"
              defaultValue={subject?.name ?? preset?.name}
              placeholder="e.g. Physics"
              maxLength={80}
              required
              aria-invalid={!!errors.name || undefined}
              autoFocus
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Level" htmlFor="subject-level" error={errors.level}>
              <NativeSelect id="subject-level" name="level" defaultValue={subject?.level ?? defaultLevel ?? ""}>
                <NativeSelectOption value="">Not set</NativeSelectOption>
                {LEVELS.map((l) => (
                  <NativeSelectOption key={l} value={l}>
                    {LEVEL_LABELS[l]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Syllabus code" htmlFor="subject-code" error={errors.syllabus_code} hint="Optional, e.g. 9702">
              <Input
                id="subject-code"
                name="syllabus_code"
                defaultValue={subject?.syllabus_code ?? preset?.code ?? ""}
                maxLength={20}
                aria-invalid={!!errors.syllabus_code || undefined}
              />
            </Field>
            <Field label="Exam date" htmlFor="subject-exam" error={errors.exam_date} hint="Your first paper, if known">
              <Input
                id="subject-exam"
                name="exam_date"
                type="date"
                defaultValue={subject?.exam_date ?? ""}
                aria-invalid={!!errors.exam_date || undefined}
              />
            </Field>
            <Field label="Target grade" htmlFor="subject-grade" error={errors.target_grade} hint="Optional, e.g. A*">
              <Input
                id="subject-grade"
                name="target_grade"
                defaultValue={subject?.target_grade ?? ""}
                maxLength={4}
                aria-invalid={!!errors.target_grade || undefined}
              />
            </Field>
          </div>
          <Field label="Exam board" htmlFor="subject-board" error={errors.board}>
            <Input
              id="subject-board"
              name="board"
              defaultValue={subject?.board ?? "Cambridge International"}
              maxLength={80}
            />
          </Field>
          <FieldSet legend="Colour" error={errors.colour}>
            <ColourPicker defaultValue={subject?.colour ?? defaultColour ?? SUBJECT_COLOURS[0]} />
          </FieldSet>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <SubmitButton pending={pending}>{subject ? "Save changes" : "Add subject"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ColourPicker({ defaultValue }: { defaultValue: string }) {
  const colours = SUBJECT_COLOURS.includes(defaultValue as (typeof SUBJECT_COLOURS)[number])
    ? SUBJECT_COLOURS
    : [defaultValue, ...SUBJECT_COLOURS];
  return (
    <div className="flex flex-wrap gap-2">
      {colours.map((c) => (
        <label key={c} className="cursor-pointer" title={c}>
          <input
            type="radio"
            name="colour"
            value={c}
            defaultChecked={c === defaultValue}
            className="peer sr-only"
            aria-label={`Colour ${c}`}
          />
          <span
            className="flex size-8 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-background transition peer-checked:ring-2 peer-checked:ring-foreground/70 peer-focus-visible:ring-2 peer-focus-visible:ring-ring [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
            style={{ backgroundColor: c }}
          >
            <Check className="size-4" aria-hidden />
          </span>
        </label>
      ))}
    </div>
  );
}
