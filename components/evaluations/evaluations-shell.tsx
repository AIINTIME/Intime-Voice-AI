"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/top-bar";
import { useT } from "@/lib/i18n/language-provider";

const subTabs = [
  { key: "qualityAnalysis", label: "Quality & Analysis", href: "/evaluations/quality-analysis" },
  { key: "complianceAudit", label: "Compliance & Audit", href: "/evaluations/compliance-audit" },
  { key: "auditLogs", label: "Audit Logs", href: "/evaluations/audit-logs" },
];

export function EvaluationsSubTabs() {
  const t = useT();
  const pathname = usePathname();
  const activeIdx = subTabs.findIndex((tab) => pathname?.startsWith(tab.href));
  const activeHref = activeIdx === -1 ? subTabs[0].href : subTabs[activeIdx].href;

  return (
    <div className="flex h-14 w-full shrink-0 items-stretch bg-[#0F2A6B]">
      {subTabs.map((tab, i) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "relative flex flex-1 items-center justify-center text-sm font-medium text-white transition-colors duration-150 ease-soft",
              i > 0 && "border-l border-white/[0.24]",
              "group"
            )}
          >
            {t(`evaluations.shell.tabs.${tab.key}`, tab.label)}
            <span
              className={cn(
                "absolute inset-x-0 bottom-0 h-0.5 bg-white transition-opacity duration-150 ease-soft",
                active ? "opacity-100" : "opacity-0 group-hover:opacity-40"
              )}
            />
          </Link>
        );
      })}
    </div>
  );
}

export function EvaluationsPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("evaluations.shell.defaultSubtitle", "Evaluations")} />
      <EvaluationsSubTabs />
    </div>
  );
}

/** Fixed filter/toolbar row beneath the sub-tab bar. */
export function ToolbarRow({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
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

/** The single scrolling region per view. Everything upstream must stay fixed-height. */
export function ContentRegion({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("scrollbar-thin min-h-0 flex-1 overflow-y-auto", className)}>
      {children}
    </div>
  );
}

/** Navy-accented primary button — Evaluations' oversight/compliance domain color. Used for the Export Compliance Report action. */
export function NavyButton({
  onClick,
  children,
  className,
  disabled,
  title,
}: {
  onClick?: () => void;
  children: React.ReactNode;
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
        "flex items-center gap-2 rounded-xl bg-[#0F2A6B] px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  );
}
