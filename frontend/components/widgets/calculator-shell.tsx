"use client";

import { cn } from "@/lib/utils";

/** Bounds-checked numeric input — calculator inputs may get quoted to a prospect, so a silently-wrong output is a credibility risk. */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  min = 0,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{label}</label>
      <div className="relative">
        <input
          type="number"
          value={Number.isFinite(value) ? value : ""}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const raw = e.target.value === "" ? 0 : Number(e.target.value);
            let v = Number.isFinite(raw) ? raw : 0;
            if (v < min) v = min;
            if (max !== undefined && v > max) v = max;
            onChange(v);
          }}
          className="w-full rounded-xl bg-base px-3 py-2 pr-14 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
        />
        {unit && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted dark:text-ink-dark-muted">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}

export function OutputStat({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div>
      <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{label}</p>
      <p
        className={cn(
          "mt-1 font-display font-bold text-ink dark:text-ink-dark",
          emphasis ? "text-3xl text-accent-orange-600 dark:text-accent-orange-400" : "text-2xl"
        )}
      >
        {value}
      </p>
    </div>
  );
}

export function OutputCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col justify-center gap-5 rounded-2xl border border-ink/10 bg-white p-5 dark:border-white/10 dark:bg-white/[0.02]">
      {children}
    </div>
  );
}
