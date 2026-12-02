"use client";

import { Input } from "@/components/ui/input";
import { DurationInput, Field, FieldSet, PillCheckboxGroup } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { updateStudyLimits } from "@/lib/actions/profile";
import type { Profile } from "@/lib/db/types";
import { WEEKDAYS } from "@/lib/labels";

/** Defaults match the database column defaults. */
const DEFAULTS = { max_daily_minutes: 180, session_minutes: 45, break_minutes: 10, buffer_percent: 15, rest_days: [] };

export function StudyLimitsForm({ profile }: { profile: Profile | null }) {
  const p = profile ?? DEFAULTS;
  const { onSubmit, pending, errors } = useActionForm(updateStudyLimits);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <FieldSet
          legend="Maximum study per day"
          error={errors.max_daily_hours ?? errors.max_daily_mins}
          hint="StudyFlow never plans more than this in a day."
        >
          <DurationInput
            hoursName="max_daily_hours"
            minutesName="max_daily_mins"
            defaultMinutes={p.max_daily_minutes}
            maxHours={12}
            invalid={!!(errors.max_daily_hours ?? errors.max_daily_mins)}
          />
        </FieldSet>
        <Field label="Session length" htmlFor="limits-session" error={errors.session_minutes} hint="Minutes per focused session (15–180).">
          <NumberWithUnit id="limits-session" name="session_minutes" defaultValue={p.session_minutes} min={15} max={180} step={5} unit="min" invalid={!!errors.session_minutes} />
        </Field>
        <Field label="Break between sessions" htmlFor="limits-break" error={errors.break_minutes} hint="Minutes (0–60).">
          <NumberWithUnit id="limits-break" name="break_minutes" defaultValue={p.break_minutes} min={0} max={60} step={5} unit="min" invalid={!!errors.break_minutes} />
        </Field>
        <Field
          label="Buffer for the unexpected"
          htmlFor="limits-buffer"
          error={errors.buffer_percent}
          hint="Share of your free time deliberately left empty (0–50%)."
        >
          <NumberWithUnit id="limits-buffer" name="buffer_percent" defaultValue={p.buffer_percent} min={0} max={50} step={5} unit="%" invalid={!!errors.buffer_percent} />
        </Field>
      </div>
      <FieldSet legend="Rest days" error={errors.rest_days} hint="No study is planned on these days.">
        <PillCheckboxGroup
          name="rest_days"
          options={WEEKDAYS.map((d) => ({ value: String(d.value), label: d.short, title: d.long }))}
          defaultValues={p.rest_days.map(String)}
        />
      </FieldSet>
      <div>
        <SubmitButton pending={pending}>Save study limits</SubmitButton>
      </div>
    </form>
  );
}

function NumberWithUnit({
  unit,
  invalid,
  ...props
}: React.ComponentProps<typeof Input> & { unit: string; invalid?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <Input type="number" inputMode="numeric" className="w-24" aria-invalid={invalid || undefined} {...props} />
      <span className="text-sm text-muted-foreground">{unit}</span>
    </div>
  );
}
