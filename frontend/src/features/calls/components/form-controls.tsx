"use client";

import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export function ToolbarSelect({
  value,
  onChange,
  options,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { label: string; value: string }[];
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none rounded-xl bg-base py-2 pl-3 pr-8 text-sm font-medium text-ink shadow-neu-raised-sm outline-none transition-all duration-200 ease-soft dark:border dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] dark:backdrop-blur-md dark:hover:bg-white/[0.09]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted"
      />
    </div>
  );
}

export function ToolbarSearch({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search
        size={14}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted"
      />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-56 rounded-xl bg-base py-2 pl-8 pr-3 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:border dark:border-white/10 dark:bg-white/[0.04] dark:text-ink-dark dark:shadow-[inset_0_1px_3px_rgba(0,0,0,0.3)] dark:backdrop-blur-md dark:placeholder:text-ink-dark-muted"
      />
    </div>
  );
}

export function ToolbarButton({
  onClick,
  children,
  variant = "secondary",
  className,
  disabled,
  title,
}: {
  onClick?: () => void;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all duration-200 ease-soft disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" &&
          "bg-gradient-accent text-white shadow-neu-raised-sm active:shadow-neu-pressed dark:shadow-none",
        variant === "secondary" &&
          "bg-base text-ink-muted shadow-neu-raised-sm hover:text-ink active:shadow-neu-pressed dark:border dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] dark:backdrop-blur-md dark:hover:bg-white/[0.1] dark:hover:text-ink-dark",
        variant === "danger" &&
          "bg-status-danger-bg text-status-danger-text shadow-neu-raised-sm hover:brightness-95 active:shadow-neu-pressed dark:border dark:border-status-danger/20 dark:bg-status-danger/15 dark:text-status-danger dark:backdrop-blur-md dark:hover:bg-status-danger/20 dark:shadow-none",
        className
      )}
    >
      {children}
    </button>
  );
}

export function MultiSelectPopover({
  label,
  selected,
  options,
  onToggle,
  onClear,
}: {
  label: string;
  selected: string[];
  options: string[];
  onToggle: (v: string) => void;
  onClear: () => void;
}) {
  const t = useT();
  return (
    <details className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:border dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] dark:backdrop-blur-md dark:hover:bg-white/[0.09] dark:hover:text-ink-dark">
        {label}
        {selected.length > 0 && (
          <span className="rounded-full bg-accent-blue-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {selected.length}
          </span>
        )}
        <ChevronDown size={13} />
      </summary>
      <div className="scrollbar-thin absolute left-0 top-full z-20 mt-2 max-h-64 w-64 overflow-y-auto rounded-xl border border-ink/10 bg-white p-2 shadow-2xl dark:border-white/10 dark:bg-[#141b18]/95 dark:shadow-[0_16px_48px_rgba(0,0,0,0.6)] dark:backdrop-blur-2xl">
        <div className="flex items-center justify-between px-1 pb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {label}
          </span>
          {selected.length > 0 && (
            <button
              onClick={onClear}
              className="text-[11px] font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400"
            >
              {t("calls.formControls.clear", "Clear")}
            </button>
          )}
        </div>
        {options.map((opt) => (
          <label
            key={opt}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/10"
          >
            <input
              type="checkbox"
              checked={selected.includes(opt)}
              onChange={() => onToggle(opt)}
              className="h-3.5 w-3.5 rounded accent-accent-blue-500"
            />
            {opt}
          </label>
        ))}
      </div>
    </details>
  );
}
