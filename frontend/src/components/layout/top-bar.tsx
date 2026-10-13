"use client";

import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export function TopBar({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between border-b border-white/40 bg-white/70 px-6 backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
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
        {actions}

        <ThemeToggle />

        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-accent text-xs font-semibold text-white shadow-neu-raised-sm dark:shadow-none">
          MC
        </div>
      </div>
    </header>
  );
}
