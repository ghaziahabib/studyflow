import { Ban, Check, CircleExclamationPoint, Contrast, Lock } from "lucide-react";
import { formatTimeRange, toHHMM } from "@/lib/clock";
import type { BlockedEvent, StudySession, Subject, Task } from "@/lib/db/types";
import { formatMinutes } from "@/lib/duration";
import { SESSION_STATUS_LABELS, TASK_TYPE_LABELS } from "@/lib/labels";
import { endTime } from "@/lib/plan/timetable";
import { cn } from "@/lib/utils";

const FALLBACK_COLOUR = "#64748b";

/**
 * One study session. The left edge is the subject colour; the states are
 * meant to be told apart at a glance:
 *   auto / manual  small badge        fixed     lock icon
 *   completed      tick, faded        missed    red outline
 *   partial        half-filled background
 */
export function SessionCard({
  session,
  task,
  subject,
  onSelect,
  size = "compact",
  actions,
}: {
  session: StudySession;
  task?: Task;
  subject?: Subject;
  onSelect: () => void;
  size?: "compact" | "comfortable";
  /** Quick actions (Done / Partly / Missed) for sessions that have started. */
  actions?: React.ReactNode;
}) {
  const colour = subject?.colour ?? FALLBACK_COLOUR;
  const start = toHHMM(session.start_time);
  const end = endTime(start, session.duration_minutes);
  const title = task?.title ?? "Task";
  const { status } = session;

  return (
    <div
      className={cn(
        "rounded-lg border bg-card shadow-xs transition hover:shadow-md",
        size === "compact" ? "text-xs" : "text-sm",
        status === "missed" && "border-destructive ring-1 ring-destructive",
      )}
      style={{
        borderLeft: `4px solid ${colour}`,
        // Half-filled: the left half tinted with the subject colour.
        background: status === "partial" ? `linear-gradient(90deg, ${colour}33 50%, transparent 50%)` : undefined,
      }}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`${title}, ${subject?.name ?? "subject"}, ${start} to ${end}, ${SESSION_STATUS_LABELS[status]}${session.is_fixed ? ", fixed" : ""}. Edit session`}
        className={cn(
          "block w-full rounded-lg text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          size === "compact" ? "p-2" : "p-3",
          actions && (size === "compact" ? "pb-1" : "pb-2"),
          status === "completed" && "opacity-55",
        )}
      >
        <span className="flex items-center gap-1">
          <StatusIcon status={status} />
          <span className="font-medium whitespace-nowrap tabular-nums">
            {start}–{end}
          </span>
          {session.is_fixed && <Lock className="ml-auto size-3 shrink-0 text-muted-foreground" aria-hidden />}
        </span>
        <span className={cn("mt-1 line-clamp-2 block font-medium", status === "completed" && "line-through")}>
          {title}
        </span>
        <span className="block truncate text-muted-foreground">
          {subject?.name ?? "Subject"} · {formatMinutes(session.duration_minutes)}
        </span>
        <span className="block truncate text-muted-foreground">{TASK_TYPE_LABELS[session.type] ?? "Study"}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span
            className={cn(
              "rounded px-1 py-px text-[10px] leading-tight font-medium",
              session.source === "auto" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {session.source === "auto" ? "Auto" : "Manual"}
          </span>
          {status !== "planned" && (
            <span
              className={cn(
                "text-[11px] font-medium",
                status === "missed" ? "text-destructive" : status === "partial" ? "text-amber-700" : "text-emerald-700",
              )}
            >
              {SESSION_STATUS_LABELS[status]}
            </span>
          )}
        </span>
      </button>
      {actions && <div className={size === "compact" ? "px-2 pb-2" : "px-3 pb-3"}>{actions}</div>}
    </div>
  );
}

function StatusIcon({ status }: { status: StudySession["status"] }) {
  if (status === "completed") return <Check className="size-3.5 text-emerald-600" aria-hidden />;
  if (status === "partial") return <Contrast className="size-3.5 text-amber-600" aria-hidden />;
  if (status === "missed") return <CircleExclamationPoint className="size-3.5 text-destructive" aria-hidden />;
  return null;
}

/** Time the student isn't free (school, tuition…), shown so gaps in the plan make sense. */
export function BlockedBlock({ event, size = "compact" }: { event: BlockedEvent; size?: "compact" | "comfortable" }) {
  return (
    <div
      className={cn(
        "rounded-lg border border-dashed bg-muted/70 text-muted-foreground",
        size === "compact" ? "p-2 text-xs" : "p-3 text-sm",
      )}
      title="Blocked: not available for study"
    >
      <span className="flex items-center gap-1 font-medium tabular-nums">
        <Ban className="size-3" aria-hidden />
        {formatTimeRange(event.start_time, event.end_time)}
      </span>
      <span className="block truncate">{event.title}</span>
    </div>
  );
}
