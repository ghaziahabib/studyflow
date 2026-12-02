import { describe, expect, it } from "vitest";
import type { Subject, Task } from "@/lib/db/types";
import { groupTasksBySubject, remainingMinutes, sortTasks } from "./task-list";

const subject = (id: string, name: string) => ({ id, name }) as Subject;
const task = (id: string, subject_id: string, deadline: string, title = id) =>
  ({ id, subject_id, deadline, title, estimated_minutes: 120, minutes_completed: 30, status: "todo" }) as Task;

describe("sortTasks", () => {
  const tasks = [task("b", "s1", "2026-12-10"), task("a", "s1", "2026-12-05"), task("c", "s1", "2026-12-10", "aaa")];

  it("sorts soonest first, breaking ties by title", () => {
    expect(sortTasks(tasks, "deadline-asc").map((t) => t.id)).toEqual(["a", "c", "b"]);
  });

  it("sorts latest first and does not mutate the input", () => {
    expect(sortTasks(tasks, "deadline-desc").map((t) => t.id)).toEqual(["c", "b", "a"]);
    expect(tasks.map((t) => t.id)).toEqual(["b", "a", "c"]);
  });
});

describe("groupTasksBySubject", () => {
  it("keeps subject order and drops subjects without tasks", () => {
    const groups = groupTasksBySubject(
      [subject("s1", "Maths"), subject("s2", "Physics"), subject("s3", "Chemistry")],
      [task("t1", "s3", "2026-12-05"), task("t2", "s1", "2026-12-06"), task("t3", "s3", "2026-12-07")],
    );
    expect(groups.map((g) => [g.subject.name, g.tasks.map((t) => t.id)])).toEqual([
      ["Maths", ["t2"]],
      ["Chemistry", ["t1", "t3"]],
    ]);
  });
});

describe("remainingMinutes", () => {
  it("subtracts completed time and is zero when done", () => {
    expect(remainingMinutes({ estimated_minutes: 120, minutes_completed: 30, status: "todo" })).toBe(90);
    expect(remainingMinutes({ estimated_minutes: 60, minutes_completed: 90, status: "in_progress" })).toBe(0);
    expect(remainingMinutes({ estimated_minutes: 120, minutes_completed: 0, status: "done" })).toBe(0);
  });
});
