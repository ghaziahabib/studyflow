"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Label + control + hint/error, with the ids wired for accessibility. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** Group of related controls (radios, toggles) with a legend. */
export function FieldSet({
  legend,
  error,
  hint,
  className,
  children,
}: {
  legend: string;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className={cn("flex flex-col gap-1.5", className)}>
      <legend className="mb-1.5 text-sm leading-none font-medium">{legend}</legend>
      {children}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </fieldset>
  );
}

/**
 * A row of pill-shaped radio buttons, e.g. difficulty 1-5. Native radios, so
 * it works with FormData and the keyboard.
 */
export function PillRadioGroup({
  name,
  options,
  defaultValue,
  invalid,
}: {
  name: string;
  options: { value: string; label: string; title?: string }[];
  defaultValue?: string;
  invalid?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" aria-invalid={invalid || undefined}>
      {options.map((o) => (
        <label key={o.value} title={o.title} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            value={o.value}
            defaultChecked={o.value === defaultValue}
            className="peer sr-only"
          />
          <span className="inline-flex h-8 min-w-9 items-center justify-center rounded-lg border bg-background px-2.5 text-sm transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-muted peer-checked:hover:bg-primary">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Multi-select pills (checkboxes) sharing one name, e.g. weekdays. */
export function PillCheckboxGroup({
  name,
  options,
  defaultValues = [],
}: {
  name: string;
  options: { value: string; label: string; title?: string }[];
  defaultValues?: string[];
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <label key={o.value} title={o.title} className="cursor-pointer">
          <input
            type="checkbox"
            name={name}
            value={o.value}
            defaultChecked={defaultValues.includes(o.value)}
            className="peer sr-only"
          />
          <span className="inline-flex h-8 min-w-11 items-center justify-center rounded-lg border bg-background px-2.5 text-sm transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-muted peer-checked:hover:bg-primary">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Hours + minutes inputs posting `${prefix}_hours` and `${prefix}_mins|minutes`. */
export function DurationInput({
  hoursName,
  minutesName,
  defaultMinutes,
  maxHours,
  invalid,
}: {
  hoursName: string;
  minutesName: string;
  defaultMinutes?: number;
  maxHours: number;
  invalid?: boolean;
}) {
  const id = useId();
  const hours = defaultMinutes === undefined ? undefined : Math.floor(defaultMinutes / 60);
  const minutes = defaultMinutes === undefined ? undefined : defaultMinutes % 60;
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1.5">
        <Input
          id={`${id}-h`}
          name={hoursName}
          type="number"
          inputMode="numeric"
          min={0}
          max={maxHours}
          defaultValue={hours ?? ""}
          placeholder="0"
          aria-label="Hours"
          aria-invalid={invalid || undefined}
          className="w-20"
        />
        <span className="text-sm text-muted-foreground">h</span>
      </div>
      <div className="flex items-center gap-1.5">
        <Input
          id={`${id}-m`}
          name={minutesName}
          type="number"
          inputMode="numeric"
          min={0}
          max={59}
          step={5}
          defaultValue={minutes ?? ""}
          placeholder="0"
          aria-label="Minutes"
          aria-invalid={invalid || undefined}
          className="w-20"
        />
        <span className="text-sm text-muted-foreground">min</span>
      </div>
    </div>
  );
}
