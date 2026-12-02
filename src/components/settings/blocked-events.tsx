"use client";

import { useState } from "react";
import { CalendarOff, Pencil, Plus, Repeat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EmptyState } from "@/components/empty-state";
import { Field, FieldSet, PillRadioGroup } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { createBlockedEvent, deleteBlockedEvent, updateBlockedEvent } from "@/lib/actions/blocked-events";
import { formatTimeRange, isAllDay, toHHMM } from "@/lib/clock";
import { formatCalendarDate } from "@/lib/dates";
import { BLOCKED_KINDS, type BlockedEvent } from "@/lib/db/types";
import { BLOCKED_KIND_LABELS, WEEKDAYS, weekdayName } from "@/lib/labels";

export function BlockedEvents({ events, today }: { events: BlockedEvent[]; today: string }) {
  const [showPast, setShowPast] = useState(false);
  const weekly = events.filter((e) => e.weekday !== null);
  const oneOff = events.filter((e) => e.event_date !== null);
  const upcoming = oneOff.filter((e) => e.event_date! >= today);
  const past = oneOff.filter((e) => e.event_date! < today);

  const addButton = (
    <BlockedEventDialog
      trigger={
        <Button variant="outline" size="sm">
          <Plus aria-hidden /> Block out time
        </Button>
      }
    />
  );

  if (events.length === 0) {
    return (
      <EmptyState
        icon={CalendarOff}
        title="Nothing blocked out yet"
        description="Add school, tuition, sport or family commitments. StudyFlow will never schedule study over them."
        action={addButton}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">{addButton}</div>
      <EventGroup title="Every week" events={weekly} empty="No weekly commitments." />
      <EventGroup title="One-off" events={upcoming} empty="No upcoming one-off events." />
      {past.length > 0 && (
        <div>
          <Button variant="link" size="sm" className="px-0" onClick={() => setShowPast((v) => !v)}>
            {showPast ? "Hide" : "Show"} past events ({past.length})
          </Button>
          {showPast && <EventGroup title="Past" events={past} empty="" muted />}
        </div>
      )}
    </div>
  );
}

function EventGroup({
  title,
  events,
  empty,
  muted,
}: {
  title: string;
  events: BlockedEvent[];
  empty: string;
  muted?: boolean;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className={muted ? "divide-y rounded-xl border opacity-60" : "divide-y rounded-xl border"}>
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                {e.weekday !== null ? <Repeat className="size-4" aria-hidden /> : <CalendarOff className="size-4" aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{e.title}</p>
                <p className="text-xs text-muted-foreground">
                  {e.weekday !== null ? `Every ${weekdayName(e.weekday)}` : formatCalendarDate(e.event_date!)} ·{" "}
                  {formatTimeRange(e.start_time, e.end_time)}
                </p>
              </div>
              <Badge variant="secondary" className="hidden sm:inline-flex">
                {BLOCKED_KIND_LABELS[e.kind]}
              </Badge>
              <div className="-mr-2 flex shrink-0">
                <BlockedEventDialog
                  event={e}
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${e.title}`} title="Edit">
                      <Pencil aria-hidden />
                    </Button>
                  }
                />
                <ConfirmDelete
                  label={`Delete ${e.title}`}
                  title={`Remove “${e.title}”?`}
                  description="This time becomes available for study again."
                  action={() => deleteBlockedEvent(e.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BlockedEventDialog({ event, trigger }: { event?: BlockedEvent; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [repeat, setRepeat] = useState<"weekly" | "once">(event?.event_date ? "once" : "weekly");
  const [allDay, setAllDay] = useState(event ? isAllDay(event.start_time, event.end_time) : false);
  const action = event ? updateBlockedEvent.bind(null, event.id) : createBlockedEvent;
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
          <DialogTitle>{event ? "Edit blocked time" : "Block out time"}</DialogTitle>
          <DialogDescription>Study is never scheduled during blocked time.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <Field label="What is it?" htmlFor="blocked-title" error={errors.title}>
              <Input
                id="blocked-title"
                name="title"
                defaultValue={event?.title}
                placeholder="e.g. School, Maths tuition, Cousin's wedding"
                maxLength={120}
                aria-invalid={!!errors.title || undefined}
                autoFocus
              />
            </Field>
            <Field label="Type" htmlFor="blocked-kind" error={errors.kind}>
              <NativeSelect id="blocked-kind" name="kind" defaultValue={event?.kind ?? "school"}>
                {BLOCKED_KINDS.map((k) => (
                  <NativeSelectOption key={k} value={k}>
                    {BLOCKED_KIND_LABELS[k]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </div>

          <FieldSet legend="How often?">
            <div className="flex gap-1.5" role="radiogroup">
              {(["weekly", "once"] as const).map((value) => (
                <label key={value} className="cursor-pointer">
                  <input
                    type="radio"
                    name="repeat"
                    value={value}
                    checked={repeat === value}
                    onChange={() => setRepeat(value)}
                    className="peer sr-only"
                  />
                  <span className="inline-flex h-8 items-center rounded-lg border px-3 text-sm peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50">
                    {value === "weekly" ? "Every week" : "One date"}
                  </span>
                </label>
              ))}
            </div>
          </FieldSet>

          {repeat === "weekly" ? (
            <FieldSet legend="Day" error={errors.weekday}>
              <PillRadioGroup
                name="weekday"
                options={WEEKDAYS.map((d) => ({ value: String(d.value), label: d.short, title: d.long }))}
                defaultValue={event?.weekday != null ? String(event.weekday) : "1"}
              />
            </FieldSet>
          ) : (
            <Field label="Date" htmlFor="blocked-date" error={errors.event_date}>
              <Input
                id="blocked-date"
                name="event_date"
                type="date"
                defaultValue={event?.event_date ?? ""}
                aria-invalid={!!errors.event_date || undefined}
              />
            </Field>
          )}

          <div className="flex items-center gap-2">
            <Checkbox id="blocked-all-day" name="all_day" checked={allDay} onCheckedChange={(v) => setAllDay(v === true)} />
            <Label htmlFor="blocked-all-day">All day</Label>
          </div>

          {!allDay && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="From" htmlFor="blocked-start" error={errors.start_time}>
                <Input
                  id="blocked-start"
                  name="start_time"
                  type="time"
                  step={300}
                  defaultValue={event && !isAllDay(event.start_time, event.end_time) ? toHHMM(event.start_time) : "08:00"}
                  aria-invalid={!!errors.start_time || undefined}
                />
              </Field>
              <Field label="To" htmlFor="blocked-end" error={errors.end_time} hint="00:00 means midnight.">
                <Input
                  id="blocked-end"
                  name="end_time"
                  type="time"
                  step={300}
                  defaultValue={
                    event && !isAllDay(event.start_time, event.end_time)
                      ? toHHMM(event.end_time === "24:00:00" ? "00:00" : event.end_time)
                      : "14:30"
                  }
                  aria-invalid={!!errors.end_time || undefined}
                />
              </Field>
            </div>
          )}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <SubmitButton pending={pending}>{event ? "Save changes" : "Block out"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
