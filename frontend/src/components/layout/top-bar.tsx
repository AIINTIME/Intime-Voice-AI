"use client";

import { Calendar, ChevronDown } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useT } from "@/lib/i18n/language-provider";

export function TopBar({
  title,
  subtitle,
  showDateRange = false,
}: {
  title: string;
  subtitle?: string;
  showDateRange?: boolean;
}) {
  const t = useT();
  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-white/40 bg-white/70 px-6 backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
      <div>
        <h1 className="font-display text-xl font-bold leading-tight text-ink dark:text-ink-dark">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex items-center gap-3">
        {showDateRange && (
          <button className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
            <Calendar size={15} />
            <span>{t("topBar.dateRange.last7Days", "Last 7 days")}</span>
            <ChevronDown size={14} />
          </button>
        )}

        <ThemeToggle />

        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-accent text-xs font-semibold text-white shadow-neu-raised-sm dark:shadow-none">
          MC
        </div>
      </div>
    </header>
  );
}
