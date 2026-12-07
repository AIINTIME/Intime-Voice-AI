"use client";

import type { ReactNode } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export function SettingsSection({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <GlassCard className={cn("flex min-h-0 flex-col p-0 max-sm:p-0", className)}>
      <div className="flex shrink-0 items-start justify-between gap-4 px-4 pt-4 max-sm:flex-wrap sm:px-6 sm:pt-5">
        <div className="min-w-0 max-sm:basis-full">
          <h3 className="font-display text-base font-bold text-ink">
            {title}
          </h3>
          {description && (
            <p className="mt-0.5 text-xs text-ink-muted">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      <div className={cn("min-h-0 flex-1 px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-4", bodyClassName)}>{children}</div>
    </GlassCard>
  );
}

export function SaveButton({
  onClick,
  saved,
  label,
  savedLabel,
}: {
  onClick: () => void;
  saved?: boolean;
  label?: string;
  savedLabel?: string;
}) {
  const t = useT();
  const resolvedLabel = label ?? t("common.save", "Save changes");
  const resolvedSavedLabel = savedLabel ?? t("common.saved", "Saved") + " ✓";
  return (
    <button
      onClick={onClick}
      className="rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed max-sm:min-h-10"
    >
      {saved ? resolvedSavedLabel : resolvedLabel}
    </button>
  );
}
