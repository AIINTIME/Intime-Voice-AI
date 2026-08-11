"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/top-bar";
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
    <div className="flex h-14 w-full shrink-0 items-stretch bg-[#0F2A6B] px-6">
      {subTabs.map((tab, i) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "relative flex flex-1 items-center justify-center text-sm font-medium transition-colors duration-150 ease-soft",
              i > 0 && "border-l border-white/25",
              active ? "text-white" : "text-white/60 hover:text-white/90"
            )}
          >
            {t(tab.key, tab.label)}
            {active && (
              <span className="absolute inset-x-6 -bottom-[1px] h-0.5 rounded-full bg-white" />
            )}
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

/** Purple-accented primary button — Agent Studio's orchestration domain color. */
export function PurpleButton({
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
        "flex items-center gap-2 rounded-xl bg-gradient-orchestration px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50",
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
        "flex items-center gap-2 rounded-xl bg-accent-teal-50 px-4 py-2 text-sm font-medium text-accent-teal-700 shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300",
        className
      )}
    >
      {children}
    </button>
  );
}
