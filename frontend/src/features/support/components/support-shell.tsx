"use client";

import { TopBar } from "@/components/layout/top-bar";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

/** Page header — single h-14 row with title (via TopBar) + inline stat strip. No sub-tab bar: this page has no sub-items. */
export function SupportPageHeader({
  title,
  stats,
}: {
  title: string;
  stats: { label: string; value: string; tone?: "default" | "danger" }[];
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={t("support.shell.defaultSubtitle", "Support")} />
      <div className="flex h-14 w-full shrink-0 items-center gap-6 border-b border-ink/10 bg-base/60 px-6 dark:border-white/10 dark:bg-white/[0.02]">
        {stats.map((s) => (
          <div key={s.label} className="flex items-baseline gap-1.5">
            <span
              className={cn(
                "text-base font-semibold tabular-nums",
                s.tone === "danger"
                  ? "text-status-danger-text dark:text-status-danger"
                  : "text-ink dark:text-ink-dark"
              )}
            >
              {s.value}
            </span>
            <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ToolbarRow({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-3 border-b border-ink/10 bg-base/60 px-6 py-3 dark:border-white/10 dark:bg-white/[0.02]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ContentRegion({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("scrollbar-thin min-h-0 flex-1 overflow-y-auto", className)}>{children}</div>;
}

/** Slate-accented primary button — Customer Support deliberately carries no saturated identity color. */
export function SlateButton({
  onClick,
  children,
  className,
  disabled,
  title,
  type = "button",
}: {
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "flex items-center gap-2 rounded-xl bg-[#32443b] px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:shadow-none",
        className
      )}
    >
      {children}
    </button>
  );
}

export function CategoryChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-[#62786D]/10 px-2 py-0.5 text-[11px] font-medium text-[#46584f] dark:bg-white/10 dark:text-ink-dark-muted">
      {children}
    </span>
  );
}
