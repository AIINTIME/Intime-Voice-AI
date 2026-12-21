import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function FormField({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label className="text-xs font-semibold text-ink-muted">
        {label}
      </label>
      {children}
      {hint && (
        <p className="text-[11px] text-ink-muted/80">{hint}</p>
      )}
    </div>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  disabled,
  type = "text",
  autoComplete,
}: {
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  type?: string;
  /** Pass "new-password" on a field where someone sets a password, so the browser does not fill in their own saved login. */
  autoComplete?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      disabled={disabled}
      autoComplete={autoComplete}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={cn(
        "min-w-0 rounded-xl bg-base px-3.5 py-2.5 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted",
        disabled && "cursor-not-allowed opacity-60"
      )}
    />
  );
}

export function Select({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string;
  onChange?: (v: string) => void;
  options: { label: string; value: string }[];
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange?.(e.target.value)}
      className={cn(
        "min-w-0 appearance-none rounded-xl bg-base px-3.5 py-2.5 text-sm font-medium text-ink shadow-neu-raised-sm outline-none transition-all duration-200 ease-soft",
        disabled && "cursor-not-allowed opacity-60"
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ease-soft max-sm:before:absolute max-sm:before:-inset-2.5 max-sm:before:content-['']",
        checked ? "bg-gradient-settings" : "bg-ink/15",
        disabled && "cursor-not-allowed opacity-50"
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-neu-raised-sm transition-transform duration-200 ease-soft",
          checked ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
}
