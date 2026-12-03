import type { BlockedKind, Level, SessionStatus, TaskStatus, TaskType } from "@/lib/db/types";

/** Display order Monday-first; values are 0 = Sunday (JS getDay / DB). */
export const WEEKDAYS = [
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
  { value: 6, short: "Sat", long: "Saturday" },
  { value: 0, short: "Sun", long: "Sunday" },
] as const;

export function weekdayName(value: number): string {
  return WEEKDAYS.find((d) => d.value === value)?.long ?? "?";
}

export const LEVEL_LABELS: Record<Level, string> = {
  O: "O Level",
  AS: "AS Level",
  A: "A Level",
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  assignment: "Assignment",
  exam_prep: "Exam prep",
  topic_revision: "Topic revision",
  past_paper: "Past paper",
  other: "Other",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  planned: "Planned",
  completed: "Done",
  partial: "Partly done",
  missed: "Missed",
};

export const BLOCKED_KIND_LABELS: Record<BlockedKind, string> = {
  school: "School",
  tuition: "Tuition",
  family: "Family",
  sport: "Sport",
  other: "Other",
};

/** Subject colours: readable on white, distinct from each other. */
export const SUBJECT_COLOURS = [
  "#4f46e5", // indigo
  "#0284c7", // sky
  "#0d9488", // teal
  "#059669", // emerald
  "#d97706", // amber
  "#ea580c", // orange
  "#e11d48", // rose
  "#c026d3", // fuchsia
  "#7c3aed", // violet
  "#475569", // slate
] as const;

/**
 * Quick-add suggestions for common Cambridge International subjects, with
 * syllabus codes. Students can still type any subject.
 */
export const COMMON_SUBJECTS: Record<Level, { name: string; code: string }[]> = {
  O: [
    { name: "Mathematics (Syllabus D)", code: "4024" },
    { name: "Physics", code: "5054" },
    { name: "Chemistry", code: "5070" },
    { name: "Biology", code: "5090" },
    { name: "Computer Science", code: "2210" },
    { name: "Economics", code: "2281" },
    { name: "English Language", code: "1123" },
  ],
  AS: [
    { name: "Mathematics", code: "9709" },
    { name: "Physics", code: "9702" },
    { name: "Chemistry", code: "9701" },
    { name: "Biology", code: "9700" },
    { name: "Computer Science", code: "9618" },
    { name: "Economics", code: "9708" },
    { name: "Further Mathematics", code: "9231" },
  ],
  A: [
    { name: "Mathematics", code: "9709" },
    { name: "Physics", code: "9702" },
    { name: "Chemistry", code: "9701" },
    { name: "Biology", code: "9700" },
    { name: "Computer Science", code: "9618" },
    { name: "Economics", code: "9708" },
    { name: "Further Mathematics", code: "9231" },
  ],
};
