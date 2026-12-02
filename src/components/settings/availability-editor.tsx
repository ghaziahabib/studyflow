"use client";

import { useState } from "react";
import { Clock, Loader2, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { Field, FieldSet, PillCheckboxGroup, PillRadioGroup } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useAction, useActionForm } from "@/components/forms/use-action-form";
import {
  createAvailabilitySlots,
  deleteAvailabilitySlot,
  updateAvailabilitySlot,
} from "@/lib/actions/availability";
import { formatTimeRange, rangeMinutes, toHHMM } from "@/lib/clock";
import type { AvailabilitySlot } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { WEEKDAYS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const DAY_OPTIONS = WEEKDAYS.map((d) => ({ value: String(d.value), label: d.short, title: d.long }));

export function AvailabilityEditor({ slots, restDays }: { slots: AvailabilitySlot[]; restDays: number[] }) {
  const total = slots
    .filter((s) => !restDays.includes(s.weekday))
    .reduce((sum, s) => sum + rangeMinutes(s), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {slots.length === 0 ? (
            "Add the times you're usually free to study. You can add several slots per day."
          ) : (
            <>
              <span className="font-medium text-foreground">{formatMinutes(total)}</span> of study time a week
              {restDays.length > 0 && " (excluding rest days)"}.
            </>
          )}
        </p>
        <SlotDialog
          trigger={
            <Button variant="outline" size="sm">
              <Plus aria-hidden /> Add time slot
            </Button>
          }
        />
      </div>

      <ul className="divide-y rounded-xl border">
        {WEEKDAYS.map((day) => {
          const daySlots = slots.filter((s) => s.weekday === day.value);
          const isRest = restDays.includes(day.value);
          return (
            <li key={day.value} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
              <div className="flex w-32 shrink-0 items-center gap-2">
                <span className="text-sm font-medium">{day.long}</span>
                {isRest && <Badge variant="outline">Rest</Badge>}
              </div>
              <div className={cn("flex flex-1 flex-wrap items-center gap-2", isRest && "opacity-50")}>
                {daySlots.length === 0 && <span className="text-sm text-muted-foreground">Not available</span>}
                {daySlots.map((slot) => (
                  <SlotChip key={slot.id} slot={slot} />
                ))}
                <SlotDialog
                  defaultWeekday={day.value}
                  trigger={
                    <Button variant="ghost" size="xs" aria-label={`Add a slot on ${day.long}`}>
                      <Plus aria-hidden /> Add
                    </Button>
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SlotChip({ slot }: { slot: AvailabilitySlot }) {
  const { run, pending } = useAction();
  const label = formatTimeRange(slot.start_time, slot.end_time);
  return (
    <span className="inline-flex items-center rounded-lg border bg-accent text-sm text-accent-foreground">
      <SlotDialog
        slot={slot}
        trigger={
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-l-lg py-1 pr-1 pl-2.5 hover:underline"
            aria-label={`Edit slot ${label}`}
          >
            <Clock className="size-3.5" aria-hidden />
            {label}
          </button>
        }
      />
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => deleteAvailabilitySlot(slot.id))}
        className="rounded-r-lg px-1.5 py-1 hover:bg-primary/10"
        aria-label={`Remove slot ${label}`}
        title="Remove"
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <X className="size-3.5" aria-hidden />}
      </button>
    </span>
  );
}

function SlotDialog({
  slot,
  defaultWeekday,
  trigger,
}: {
  /** Edit this slot; omit to add new ones. */
  slot?: AvailabilitySlot;
  defaultWeekday?: number;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const action = slot ? updateAvailabilitySlot.bind(null, slot.id) : createAvailabilitySlots;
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{slot ? "Edit time slot" : "Add a time slot"}</DialogTitle>
          <DialogDescription>
            {slot ? "Change when this slot is." : "When are you usually free to study? Pick every day it applies to."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <FieldSet legend={slot ? "Day" : "Days"} error={errors.weekdays}>
            {slot ? (
              <PillRadioGroup name="weekdays" options={DAY_OPTIONS} defaultValue={String(slot.weekday)} />
            ) : (
              <PillCheckboxGroup
                name="weekdays"
                options={DAY_OPTIONS}
                defaultValues={defaultWeekday === undefined ? [] : [String(defaultWeekday)]}
              />
            )}
          </FieldSet>
          <div className="grid grid-cols-2 gap-4">
            <Field label="From" htmlFor="slot-start" error={errors.start_time}>
              <Input
                id="slot-start"
                name="start_time"
                type="time"
                step={300}
                defaultValue={slot ? toHHMM(slot.start_time) : "16:00"}
                aria-invalid={!!errors.start_time || undefined}
              />
            </Field>
            <Field label="To" htmlFor="slot-end" error={errors.end_time} hint="00:00 means midnight.">
              <Input
                id="slot-end"
                name="end_time"
                type="time"
                step={300}
                defaultValue={slot ? toHHMM(slot.end_time === "24:00:00" ? "00:00" : slot.end_time) : "18:00"}
                aria-invalid={!!errors.end_time || undefined}
              />
            </Field>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <SubmitButton pending={pending}>{slot ? "Save slot" : "Add slot"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
