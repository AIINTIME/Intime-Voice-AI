"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
import { useT } from "@/lib/i18n/language-provider";

export function WidgetsSubTabs() {
  const t = useT();
  const subTabs = [
    { label: t("widgets.shell.tabs.emailMarketing", "Email Marketing"), href: "/widgets/email-marketing" },
    { label: t("widgets.shell.tabs.leadCostCalculator", "Lead Cost Calculator"), href: "/widgets/lead-cost-calculator" },
    { label: t("widgets.shell.tabs.roiCalculator", "ROI Calculator"), href: "/widgets/roi-calculator" },
    { label: t("widgets.shell.tabs.callScriptBuilder", "Call Script Builder"), href: "/widgets/call-script-builder" },
    { label: t("widgets.shell.tabs.widgetMarketplace", "Widget Marketplace"), href: "/widgets/marketplace" },
  ];
  const pathname = usePathname();
  const activeIdx = subTabs.findIndex((tab) => tab.href === pathname);
  const activeHref = activeIdx === -1 ? subTabs[0].href : pathname;

  return (
    <div className="flex h-16 w-full shrink-0 items-center gap-3 border-b border-ink/10 bg-base/60 px-6 dark:border-white/[0.06] dark:bg-white/[0.015]">
      {subTabs.map((tab) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "flex flex-1 items-center justify-center rounded-xl px-3 py-2.5 text-center text-sm font-medium backdrop-blur-md transition-all duration-200 ease-soft",
              active
                ? cn(
                    "border border-accent-orange-500 bg-accent-orange-500 text-white shadow-md hover:bg-accent-orange-600",
                    "dark:border-accent-orange-500 dark:bg-accent-orange-500 dark:text-white dark:shadow-none dark:hover:bg-accent-orange-600"
                  )
                : cn(
                    "border border-white/60 bg-white/70 text-ink shadow-sm hover:bg-white/90",
                    "dark:border-white/10 dark:bg-[#161925]/80 dark:text-ink-dark-muted dark:hover:border-white/20 dark:hover:bg-[#1D2130]/80 dark:hover:text-ink-dark"
                  )
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}

export function WidgetsPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("widgets.shell.defaultSubtitle", "Widgets")} />
      <WidgetsSubTabs />
    </div>
  );
}

/** Fixed filter/toolbar row beneath the sub-tab bar. Omitted entirely on the calculator pages. */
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

/** Orange-accented primary button — Widgets' domain color. New Campaign/Script/Save Scenario actions only. */
export function OrangeButton({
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
        "flex items-center gap-2 rounded-xl bg-gradient-widgets px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:shadow-none",
        className
      )}
    >
      {children}
    </button>
  );
}
