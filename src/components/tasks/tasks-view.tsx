"use client";

import { useState } from "react";
import { BookOpen, ListChecks, Pencil, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EmptyState } from "@/components/empty-state";
import { useAction } from "@/components/forms/use-action-form";
import { SubjectCard } from "@/components/subjects/subject-card";
import { SubjectDialog } from "@/components/subjects/subject-dialog";
import { deleteTask, setTaskStatus } from "@/lib/actions/tasks";
import { daysBetween, formatCalendarDate } from "@/lib/dates";
import type { Level, Subject, Task } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { SUBJECT_COLOURS, TASK_TYPE_LABELS } from "@/lib/labels";
import { groupTasksBySubject, remainingMinutes, sortTasks, type TaskSort } from "@/lib/task-list";
import { cn } from "@/lib/utils";
import { TaskDialog } from "./task-dialog";

export function TasksView({
  subjects,
  tasks,
  today,
  defaultLevel,
}: {
  subjects: Subject[];
  tasks: Task[];
  today: string;
  defaultLevel: Level | null;
}) {
  const [sort, setSort] = useState<TaskSort>("deadline-asc");
  const [showDone, setShowDone] = useState(false);

  const visible = sortTasks(showDone ? tasks : tasks.filter((t) => t.status !== "done"), sort);
  const groups = groupTasksBySubject(subjects, visible);
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const nextColour = SUBJECT_COLOURS[subjects.length % SUBJECT_COLOURS.length];

  const addSubject = (
    <SubjectDialog
      defaultLevel={defaultLevel}
      defaultColour={nextColour}
      trigger={
        <Button variant="outline">
          <Plus aria-hidden /> Add subject
        </Button>
      }
    />
  );

  return (
    <div className="flex flex-col gap-10">
      {/* Subjects */}
      <section aria-labelledby="subjects-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="subjects-heading" className="text-lg font-semibold">
            Subjects
          </h2>
          {subjects.length > 0 && addSubject}
        </div>
        {subjects.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No subjects yet"
            description="Add the subjects you're studying. Each one gets a colour and an exam countdown."
            action={addSubject}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((s) => {
              const own = tasks.filter((t) => t.subject_id === s.id);
              return (
                <SubjectCard
                  key={s.id}
                  subject={s}
                  today={today}
                  totalTasks={own.length}
                  openTasks={own.filter((t) => t.status !== "done").length}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Tasks */}
      <section aria-labelledby="tasks-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="tasks-heading" className="text-lg font-semibold">
            Tasks
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            {tasks.length > 0 && (
              <>
                <div className="flex items-center gap-2">
                  <Label htmlFor="task-sort" className="text-muted-foreground">
                    Sort
                  </Label>
                  <NativeSelect
                    id="task-sort"
                    size="sm"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as TaskSort)}
                  >
                    <NativeSelectOption value="deadline-asc">Deadline: soonest first</NativeSelectOption>
                    <NativeSelectOption value="deadline-desc">Deadline: latest first</NativeSelectOption>
                  </NativeSelect>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox id="show-done" checked={showDone} onCheckedChange={(v) => setShowDone(v === true)} />
                  <Label htmlFor="show-done" className="text-muted-foreground">
                    Show done ({doneCount})
                  </Label>
                </div>
              </>
            )}
            {subjects.length > 0 && (
              <TaskDialog
                subjects={subjects}
                trigger={
                  <Button>
                    <Plus aria-hidden /> Add task
                  </Button>
                }
              />
            )}
          </div>
        </div>

        {subjects.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="Add a subject first"
            description="Tasks belong to a subject. Once you've added one, you can add assignments, exam prep and revision here."
          />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="No tasks yet"
            description="Add assignments, exam prep, topic revision or past papers, with a deadline and a time estimate."
            action={
              <TaskDialog
                subjects={subjects}
                trigger={
                  <Button>
                    <Plus aria-hidden /> Add your first task
                  </Button>
                }
              />
            }
          />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="All caught up"
            description="Every task is done. Tick “Show done” to see them, or add something new."
          />
        ) : (
          <div className="flex flex-col gap-6">
            {groups.map(({ subject, tasks: list }) => (
              <div key={subject.id} className="rounded-2xl border bg-card shadow-xs">
                <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
                  <h3 className="flex min-w-0 items-center gap-2 font-medium">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: subject.colour }} aria-hidden />
                    <span className="truncate">{subject.name}</span>
                  </h3>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatMinutes(list.reduce((sum, t) => sum + remainingMinutes(t), 0))} left
                  </span>
                </div>
                <ul className="divide-y">
                  {list.map((task) => (
                    <TaskRow key={task.id} task={task} subjects={subjects} today={today} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function TaskRow({ task, subjects, today }: { task: Task; subjects: Subject[]; today: string }) {
  const { run, pending } = useAction();
  const done = task.status === "done";
  const days = daysBetween(today, task.deadline);

  return (
    <li className={cn("flex items-start gap-3 px-5 py-3.5", pending && "opacity-60")}>
      <Checkbox
        className="mt-1"
        checked={done}
        disabled={pending}
        aria-label={done ? `Mark “${task.title}” as not done` : `Mark “${task.title}” as done`}
        onCheckedChange={() => run(() => setTaskStatus(task.id, done ? "todo" : "done"))}
      />
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium", done && "text-muted-foreground line-through")}>{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <Badge variant="secondary">{TASK_TYPE_LABELS[task.type]}</Badge>
          {task.status === "in_progress" && <Badge variant="outline">In progress</Badge>}
          <DeadlineLabel deadline={task.deadline} days={days} done={done} />
          <span>{formatMinutes(task.estimated_minutes)}</span>
          <span title={`Difficulty ${task.difficulty} of 5`} aria-label={`Difficulty ${task.difficulty} of 5`}>
            {"●".repeat(task.difficulty)}
            <span className="opacity-30">{"●".repeat(5 - task.difficulty)}</span>
          </span>
          {task.priority_boost !== 0 && (
            <span className="font-medium text-primary">
              Priority {task.priority_boost > 0 ? `+${task.priority_boost}` : `−${-task.priority_boost}`}
            </span>
          )}
        </div>
        {task.notes && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{task.notes}</p>}
      </div>
      <div className="-mr-2 flex shrink-0">
        <TaskDialog
          task={task}
          subjects={subjects}
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={`Edit “${task.title}”`} title="Edit">
              <Pencil aria-hidden />
            </Button>
          }
        />
        <ConfirmDelete
          label={`Delete “${task.title}”`}
          title="Delete this task?"
          description={`“${task.title}” will be removed. This can't be undone.`}
          action={() => deleteTask(task.id)}
        />
      </div>
    </li>
  );
}

function DeadlineLabel({ deadline, days, done }: { deadline: string; days: number; done: boolean }) {
  const date = formatCalendarDate(deadline, { year: false });
  if (done) return <span>Due {date}</span>;
  if (days < 0) {
    return (
      <span className="font-medium text-destructive">
        Overdue by {-days} day{days === -1 ? "" : "s"} · {date}
      </span>
    );
  }
  if (days === 0) return <span className="font-medium text-destructive">Due today</span>;
  if (days === 1) return <span className="font-medium text-amber-700">Due tomorrow</span>;
  return (
    <span className={cn(days <= 3 && "font-medium text-amber-700")}>
      Due {date} · in {days} days
    </span>
  );
}
