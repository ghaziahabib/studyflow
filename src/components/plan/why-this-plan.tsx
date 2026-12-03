import { formatCalendarDate, relativeDays } from "@/lib/dates";
import type { PriorityRow } from "@/lib/plan/preview";
import type { PriorityBreakdown } from "@/lib/scheduler";
import { PRIORITY_WEIGHTS } from "@/lib/scheduler/config";
import { cn } from "@/lib/utils";

/** The six score parts, with the most points each can add (from config.ts). */
const FACTORS: { key: Exclude<keyof PriorityBreakdown, "total">; label: string; max: number }[] = [
  { key: "urgency", label: "Deadline", max: PRIORITY_WEIGHTS.urgency },
  { key: "workload", label: "Workload", max: PRIORITY_WEIGHTS.workload },
  { key: "difficulty", label: "Difficulty", max: PRIORITY_WEIGHTS.difficulty },
  { key: "confidence", label: "Low confidence", max: PRIORITY_WEIGHTS.lowConfidence },
  { key: "pastPapers", label: "Past papers", max: PRIORITY_WEIGHTS.pastPapers },
  { key: "boost", label: "Your boost", max: PRIORITY_WEIGHTS.boostPerStep * 2 },
];

/**
 * "Why this plan?": the top tasks and how their priority score is made up.
 * Pure markup, so it renders in Server and Client Components alike.
 */
export function WhyThisPlan({ rows, className }: { rows: PriorityRow[]; className?: string }) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="why-heading" className={cn("rounded-2xl border bg-card p-5", className)}>
      <h2 id="why-heading" className="font-semibold">
        Why this plan?
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Each task gets a score from these six parts. Higher scores are planned first, as long as every deadline can
        still be met.
      </p>
      <ol className="mt-4 flex flex-col gap-4">
        {rows.map((row, i) => (
          <li key={row.taskId} className="rounded-xl border p-3">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 text-xs font-medium text-muted-foreground tabular-nums">{i + 1}.</span>
              <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.colour }} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{row.title}</p>
                <p className="text-xs text-muted-foreground">
                  {row.subjectName} · {row.dueIsExam ? "Exam" : "Due"} {formatCalendarDate(row.dueDate, { year: false })} (
                  {relativeDays(row.daysLeft)})
                </p>
              </div>
              <span className="text-right">
                <span className="block text-lg leading-none font-semibold tabular-nums">{row.breakdown.total}</span>
                <span className="text-[11px] text-muted-foreground">score</span>
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {FACTORS.map((f) => (
                <FactorBar key={f.key} label={f.label} value={row.breakdown[f.key]} max={f.max} />
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FactorBar({ label, value, max }: { label: string; value: number; max: number }) {
  const negative = value < 0;
  const width = Math.min(100, (Math.abs(value) / max) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className={cn("font-medium tabular-nums", negative && "text-emerald-700")}>
          {value > 0 ? "+" : negative ? "−" : ""}
          {Math.abs(value)}
        </dd>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${label}: ${value} of up to ${max} points${negative ? " (lowers priority)" : ""}`}
      >
        <div
          className={cn("h-full rounded-full", negative ? "bg-emerald-500" : "bg-primary")}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}
