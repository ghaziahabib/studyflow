"use client";

import { CalendarClock, Pencil, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteSubject } from "@/lib/actions/subjects";
import { daysBetween, formatCalendarDate } from "@/lib/dates";
import type { Subject } from "@/lib/db/types";
import { LEVEL_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { SubjectDialog } from "./subject-dialog";

export function SubjectCard({
  subject,
  today,
  openTasks,
  totalTasks,
}: {
  subject: Subject;
  /** Today's date in the student's timezone ("YYYY-MM-DD"). */
  today: string;
  openTasks: number;
  totalTasks: number;
}) {
  return (
    <article className="relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs">
      <div className="h-1.5" style={{ backgroundColor: subject.colour }} aria-hidden />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-semibold" title={subject.name}>
              {subject.name}
            </h3>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {[subject.level && LEVEL_LABELS[subject.level], subject.syllabus_code, subject.board]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="-mt-1 -mr-2 flex shrink-0">
            <SubjectDialog
              subject={subject}
              trigger={
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${subject.name}`} title="Edit">
                  <Pencil aria-hidden />
                </Button>
              }
            />
            <ConfirmDelete
              label={`Delete ${subject.name}`}
              title={`Delete ${subject.name}?`}
              description={
                totalTasks > 0
                  ? `This also deletes its ${totalTasks} task${totalTasks === 1 ? "" : "s"}. This can't be undone.`
                  : "This can't be undone."
              }
              action={() => deleteSubject(subject.id)}
            />
          </div>
        </div>

        <ExamCountdown examDate={subject.exam_date} today={today} />

        <div className="mt-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            {openTasks} open task{openTasks === 1 ? "" : "s"}
          </span>
          {subject.target_grade && (
            <Badge variant="secondary" className="gap-1">
              <Target className="size-3" aria-hidden />
              Target {subject.target_grade}
            </Badge>
          )}
        </div>
      </div>
    </article>
  );
}

function ExamCountdown({ examDate, today }: { examDate: string | null; today: string }) {
  if (!examDate) {
    return <p className="text-sm text-muted-foreground">No exam date set</p>;
  }
  const days = daysBetween(today, examDate);
  const label =
    days > 1 ? `${days} days` : days === 1 ? "Tomorrow" : days === 0 ? "Today" : "Exam passed";
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl",
          days < 0 ? "bg-muted text-muted-foreground" : days <= 14 ? "bg-destructive/10 text-destructive" : "bg-accent text-accent-foreground",
        )}
      >
        <CalendarClock className="size-5" aria-hidden />
      </span>
      <div>
        <p className="text-lg leading-tight font-semibold">
          {label}
          {days > 1 && <span className="text-sm font-normal text-muted-foreground"> to exam</span>}
        </p>
        <p className="text-xs text-muted-foreground">{formatCalendarDate(examDate)}</p>
      </div>
    </div>
  );
}
