"use client";

import { AlertTriangle, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { breachSeverity, type BreachType } from "@/features/calls/data/calls";
import { useT } from "@/lib/i18n/language-provider";

export function BreachChip({ type }: { type: BreachType }) {
  const severity = breachSeverity[type];
  const Icon = severity === "danger" ? ShieldAlert : AlertTriangle;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        severity === "danger"
          ? "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger"
          : "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning"
      )}
    >
      <Icon size={11} />
      {type}
    </span>
  );
}

export function BreachTagRow({ tags }: { tags: BreachType[] }) {
  const t = useT();
  if (tags.length === 0) {
    return <span className="text-ink-muted dark:text-ink-dark-muted">{t("calls.breachChip.none", "—")}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <BreachChip key={t} type={t} />
      ))}
    </div>
  );
}
