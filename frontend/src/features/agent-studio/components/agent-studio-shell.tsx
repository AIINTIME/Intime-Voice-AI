"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
import { useT } from "@/lib/i18n/language-provider";

const subTabs = [
  { label: "Agents", href: "/agent-studio/agents", key: "agentStudio.shell.tabs.agents" },
  { label: "Tools", href: "/agent-studio/tools", key: "agentStudio.shell.tabs.tools" },
  { label: "MCPs", href: "/agent-studio/mcps", key: "agentStudio.shell.tabs.mcps" },
  { label: "Knowledge Base", href: "/agent-studio/knowledge-base", key: "agentStudio.shell.tabs.knowledgeBase" },
  { label: "Regression Tests", href: "/agent-studio/regression-tests", key: "agentStudio.shell.tabs.regressionTests" },
];

export function AgentStudioSubTabs() {
  const t = useT();
  const pathname = usePathname();
  const activeIdx = subTabs.findIndex((tab) => pathname?.startsWith(tab.href));
  const activeHref = activeIdx === -1 ? subTabs[0].href : subTabs[activeIdx].href;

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
                    "border border-accent-blue-500 bg-accent-blue-500 text-white shadow-md hover:bg-accent-blue-600",
                    "dark:border-accent-blue-500 dark:bg-accent-blue-500 dark:text-white dark:shadow-none dark:hover:bg-accent-blue-600"
                  )
                : cn(
                    "border border-white/60 bg-white/70 text-ink shadow-sm hover:bg-white/90",
                    "dark:border-white/10 dark:bg-[#161925]/80 dark:text-ink-dark-muted dark:hover:border-white/20 dark:hover:bg-[#1D2130]/80 dark:hover:text-ink-dark"
                  )
            )}
          >
            {t(tab.key, tab.label)}
          </Link>
        );
      })}
    </div>
  );
}

export function AgentStudioPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("agentStudio.shell.title", "Agent Studio")} />
      <AgentStudioSubTabs />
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

/** Blue-accented primary button — matches Agent Studio's active sub-tab color. */
export function BlueButton({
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
        "flex items-center gap-2 rounded-xl border border-accent-blue-500 bg-accent-blue-500 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:bg-accent-blue-600 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:shadow-none dark:hover:bg-accent-blue-600",
        className
      )}
    >
      {children}
    </button>
  );
}

/** Teal-accented secondary button — Core AI pipeline domain color, used for Run Regression Suite etc. */
export function TealButton({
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
        "flex items-center gap-2 rounded-xl bg-accent-teal-50 px-4 py-2 text-sm font-medium text-accent-teal-700 shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:border dark:border-accent-teal-400/20 dark:bg-accent-teal-500/[0.12] dark:text-accent-teal-300 dark:shadow-none dark:hover:bg-accent-teal-500/[0.18]",
        className
      )}
    >
      {children}
    </button>
  );
}
