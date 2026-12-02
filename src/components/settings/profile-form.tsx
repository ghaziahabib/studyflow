"use client";

import { useState } from "react";
import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field } from "@/components/forms/fields";
import { SubmitButton } from "@/components/forms/submit-button";
import { useActionForm } from "@/components/forms/use-action-form";
import { updateProfile } from "@/lib/actions/profile";
import type { ActionResult } from "@/lib/actions/result";
import { LEVELS, type Profile } from "@/lib/db/types";
import { LEVEL_LABELS } from "@/lib/labels";
import { useDetectedTimeZone } from "@/lib/use-detected-time-zone";

export function ProfileForm({
  profile,
  timeZones,
  fallbackTimeZone,
  submitLabel = "Save profile",
  onSaved,
}: {
  profile: Profile | null;
  /** IANA zones offered in the picker (from the server, so SSR and client match). */
  timeZones: string[];
  /** Used when the profile has no timezone yet (browser-detected or UTC). */
  fallbackTimeZone: string;
  submitLabel?: string;
  onSaved?: (result: Extract<ActionResult, { ok: true }>) => void;
}) {
  const detected = useDetectedTimeZone();
  const [timeZone, setTimeZone] = useState(profile?.timezone ?? fallbackTimeZone);
  const { onSubmit, pending, errors } = useActionForm(updateProfile, { onSuccess: onSaved });
  const options = timeZones.includes(timeZone) ? timeZones : [timeZone, ...timeZones];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" htmlFor="profile-name" error={errors.name} hint="Optional. Used to greet you.">
          <Input id="profile-name" name="name" defaultValue={profile?.name ?? ""} maxLength={80} autoComplete="given-name" />
        </Field>
        <Field label="Level" htmlFor="profile-level" error={errors.level} hint="Your main qualification this year.">
          <NativeSelect id="profile-level" name="level" defaultValue={profile?.level ?? ""}>
            <NativeSelectOption value="">Not set</NativeSelectOption>
            {LEVELS.map((l) => (
              <NativeSelectOption key={l} value={l}>
                {LEVEL_LABELS[l]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field
        label="Timezone"
        htmlFor="profile-tz"
        error={errors.timezone}
        hint="All deadlines, sessions and times are shown in this timezone."
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <NativeSelect
            id="profile-tz"
            name="timezone"
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
            aria-invalid={!!errors.timezone || undefined}
          >
            {options.map((tz) => (
              <NativeSelectOption key={tz} value={tz}>
                {tz.replaceAll("_", " ")}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {detected && detected !== timeZone && (
            <Button type="button" variant="outline" onClick={() => setTimeZone(detected)} className="shrink-0">
              <LocateFixed aria-hidden /> Use {detected.replaceAll("_", " ")}
            </Button>
          )}
        </div>
      </Field>
      <div>
        <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
