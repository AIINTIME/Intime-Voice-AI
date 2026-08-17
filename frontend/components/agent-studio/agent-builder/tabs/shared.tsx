"use client";

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{hint}</p>}
    </div>
  );
}

export function Select({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function ProviderSelect({
  value,
  onChange,
  options,
  placeholder = "Select a provider…",
}: {
  value: string | null;
  onChange: (v: string) => void;
  options: { id: string; label: string; configured: boolean }[];
  placeholder?: string;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {options.map((o) => (
        <option key={o.id} value={o.id} disabled={!o.configured}>
          {o.label}
          {!o.configured ? " (not configured)" : ""}
        </option>
      ))}
    </select>
  );
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = "",
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {label}
        </label>
        <span className="rounded-lg bg-accent-teal-50 px-2 py-0.5 font-mono text-xs font-semibold text-accent-teal-700 dark:bg-accent-teal-500/15 dark:text-accent-teal-300">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink/10 accent-accent-teal-500 dark:bg-white/10"
      />
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
      <div>
        <p className="text-sm font-medium text-ink dark:text-ink-dark">{label}</p>
        {description && <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{description}</p>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 rounded accent-accent-teal-500"
      />
    </label>
  );
}

export function TabPanel({ children }: { children: React.ReactNode }) {
  return <div className="flex max-w-2xl flex-col gap-5 p-6">{children}</div>;
}

export function SectionHeading({ icon: Icon, children }: { icon?: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 border-b border-accent-teal-200/50 pb-2 text-accent-teal-700 dark:border-accent-teal-500/20 dark:text-accent-teal-300">
      {Icon && <Icon size={15} />}
      <h3 className="text-sm font-bold">{children}</h3>
    </div>
  );
}
