import { cn } from "@/lib/utils";

/** Fixed two-column expected/actual (or before/after) diff. Shared by Regression Tests and Audit Logs. */
export function SyncedDiff({
  expected,
  actual,
  expectedLabel = "Expected",
  actualLabel = "Actual",
}: {
  expected: string;
  actual: string;
  expectedLabel?: string;
  actualLabel?: string;
}) {
  const mismatch = expected !== actual;
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
        {expectedLabel} vs. {actualLabel}
      </p>
      <div className="grid grid-cols-2 gap-0 overflow-hidden rounded-xl border border-ink/10 dark:border-white/10">
        <div className="border-r border-ink/10 bg-status-success-bg/40 p-3 dark:border-white/10 dark:bg-status-success/[0.06]">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-status-success-text dark:text-status-success">
            {expectedLabel}
          </p>
          <p className="whitespace-pre-wrap font-mono text-xs text-ink dark:text-ink-dark">{expected}</p>
        </div>
        <div className={cn("p-3", mismatch ? "bg-status-danger-bg/40 dark:bg-status-danger/[0.06]" : "bg-status-success-bg/40 dark:bg-status-success/[0.06]")}>
          <p
            className={cn(
              "mb-1 text-[10px] font-semibold uppercase tracking-wide",
              mismatch ? "text-status-danger-text dark:text-status-danger" : "text-status-success-text dark:text-status-success"
            )}
          >
            {actualLabel}
          </p>
          <p className="whitespace-pre-wrap font-mono text-xs text-ink dark:text-ink-dark">{actual}</p>
        </div>
      </div>
    </div>
  );
}
