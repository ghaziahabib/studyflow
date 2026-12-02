"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useAction } from "@/components/forms/use-action-form";
import { AvailabilityEditor } from "@/components/settings/availability-editor";
import { ProfileForm } from "@/components/settings/profile-form";
import { SubjectDialog } from "@/components/subjects/subject-dialog";
import { completeOnboarding } from "@/lib/actions/profile";
import type { AvailabilitySlot, Profile, Subject } from "@/lib/db/types";
import { COMMON_SUBJECTS, LEVEL_LABELS, SUBJECT_COLOURS } from "@/lib/labels";

const STEPS = [
  { title: "About you", description: "Your level and timezone, so dates and suggestions fit you." },
  { title: "Your subjects", description: "Add the subjects you're studying. You can add exam dates now or later." },
  { title: "When can you study?", description: "Add the times you're usually free. StudyFlow plans sessions only inside these." },
];

export function OnboardingWizard({
  profile,
  subjects,
  slots,
  timeZones,
  fallbackTimeZone,
}: {
  profile: Profile | null;
  subjects: Subject[];
  slots: AvailabilitySlot[];
  timeZones: string[];
  fallbackTimeZone: string;
}) {
  const [step, setStep] = useState(0);
  const finish = useAction();
  const current = STEPS[step];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-muted-foreground">
          Step {step + 1} of {STEPS.length}
        </p>
        <Button variant="ghost" size="sm" disabled={finish.pending} onClick={() => finish.run(completeOnboarding)}>
          Skip setup
        </Button>
      </div>
      <Progress value={((step + 1) / STEPS.length) * 100} aria-label="Setup progress" />

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-xl">{current.title}</CardTitle>
          <CardDescription>{current.description}</CardDescription>
        </CardHeader>
        <CardContent>
          {step === 0 && (
            <ProfileForm
              profile={profile}
              timeZones={timeZones}
              fallbackTimeZone={fallbackTimeZone}
              submitLabel="Save and continue"
              onSaved={() => setStep(1)}
            />
          )}
          {step === 1 && <SubjectsStep subjects={subjects} profile={profile} />}
          {step === 2 && <AvailabilityEditor slots={slots} restDays={profile?.rest_days ?? []} />}
        </CardContent>
      </Card>

      {step > 0 && (
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" onClick={() => setStep(step - 1)} disabled={finish.pending}>
            <ArrowLeft aria-hidden /> Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={() => setStep(step + 1)}>
              {step === 1 && subjects.length === 0 ? "Skip this step" : "Continue"} <ArrowRight aria-hidden />
            </Button>
          ) : (
            <Button onClick={() => finish.run(completeOnboarding)} disabled={finish.pending}>
              {finish.pending && <Loader2 className="animate-spin" aria-hidden />}
              Finish setup
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function SubjectsStep({ subjects, profile }: { subjects: Subject[]; profile: Profile | null }) {
  const level = profile?.level ?? null;
  const taken = new Set(subjects.map((s) => s.name.trim().toLowerCase()));
  const suggestions = COMMON_SUBJECTS[level ?? "A"].filter((s) => !taken.has(s.name.toLowerCase()));
  const nextColour = SUBJECT_COLOURS[subjects.length % SUBJECT_COLOURS.length];

  return (
    <div className="flex flex-col gap-6">
      {subjects.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {subjects.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl border px-4 py-2.5">
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.colour }} aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
              <span className="text-xs text-muted-foreground">
                {[s.level && LEVEL_LABELS[s.level], s.syllabus_code].filter(Boolean).join(" · ")}
              </span>
              <SubjectDialog
                subject={s}
                trigger={
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${s.name}`}>
                    <Pencil aria-hidden />
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No subjects yet. Pick a common one below or add your own.</p>
      )}

      {suggestions.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">
            Common {level ? LEVEL_LABELS[level] : "Cambridge"} subjects
          </p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <SubjectDialog
                key={s.code}
                preset={s}
                defaultLevel={level}
                defaultColour={nextColour}
                trigger={
                  <Button variant="outline" size="sm">
                    <Plus aria-hidden /> {s.name} <span className="text-muted-foreground">{s.code}</span>
                  </Button>
                }
              />
            ))}
          </div>
        </div>
      )}

      <div>
        <SubjectDialog
          defaultLevel={level}
          defaultColour={nextColour}
          trigger={
            <Button>
              <Plus aria-hidden /> Add a subject
            </Button>
          }
        />
      </div>
    </div>
  );
}
