import type { Subject, Task } from "@/lib/db/types";

export type TaskSort = "deadline-asc" | "deadline-desc";

// Plain code-point comparison, not localeCompare: server and browser must agree
// on the order or React reports a hydration mismatch.
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Sorts by deadline (then title, so the order is stable). Pure, unit-tested. */
export function sortTasks(tasks: Task[], sort: TaskSort): Task[] {
  const dir = sort === "deadline-asc" ? 1 : -1;
  return [...tasks].sort((a, b) => dir * compare(a.deadline, b.deadline) || compare(a.title, b.title));
}

/** Groups tasks under their subject, keeping the subjects' order and dropping empty groups. */
export function groupTasksBySubject(subjects: Subject[], tasks: Task[]): { subject: Subject; tasks: Task[] }[] {
  const bySubject = new Map<string, Task[]>();
  for (const task of tasks) {
    const list = bySubject.get(task.subject_id) ?? [];
    list.push(task);
    bySubject.set(task.subject_id, list);
  }
  return subjects
    .map((subject) => ({ subject, tasks: bySubject.get(subject.id) ?? [] }))
    .filter((group) => group.tasks.length > 0);
}

/** Minutes still to do on a task. */
export function remainingMinutes(task: Pick<Task, "estimated_minutes" | "minutes_completed" | "status">): number {
  if (task.status === "done") return 0;
  return Math.max(0, task.estimated_minutes - task.minutes_completed);
}
