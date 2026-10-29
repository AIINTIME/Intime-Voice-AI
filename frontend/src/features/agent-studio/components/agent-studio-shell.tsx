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
    <div className="flex w-full flex-wrap items-center gap-2">
      {subTabs.map((tab) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "flex h-10 items-center justify-center whitespace-nowrap rounded-xl border px-4 text-[13.5px] transition-all duration-200 ease-soft",
              active
                ? "border-white/35 bg-gradient-accent font-semibold text-white shadow-[0_10px_22px_rgba(37,99,235,0.32)]"
                : "border-white bg-white/70 font-medium text-ink shadow-[0_4px_12px_rgba(37,99,235,0.07)] hover:-translate-y-px hover:bg-white dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-none dark:hover:bg-white/10 dark:hover:text-ink-dark"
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
  actions,
  icon,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("agentStudio.shell.title", "Agent Studio")} actions={actions} icon={icon}>
        <AgentStudioSubTabs />
      </TopBar>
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
        "flex shrink-0 flex-wrap items-center gap-3 border-b border-white/60 bg-white/25 px-6 py-3 dark:border-white/[0.07] dark:bg-white/[0.02]",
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
  variant = "solid",
}: {
  variant?: "solid" | "outline" | "danger";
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
        "flex items-center gap-2 rounded-[14px] border px-4 py-2.5 text-[13.5px] font-semibold transition-all duration-200 ease-soft hover:-translate-y-px active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0",
        variant === "solid"
          ? "border-white/35 bg-gradient-accent text-white shadow-[0_12px_26px_rgba(37,99,235,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] [text-shadow:0_1px_1px_rgba(16,38,74,0.25)] hover:brightness-105 dark:shadow-[0_12px_26px_rgba(37,99,235,0.3),inset_0_1px_0_rgba(255,255,255,0.3)]"
          : variant === "danger"
            ? "border-[#ef4444]/55 bg-white/70 text-[#dc2626] backdrop-blur-md hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white hover:shadow-[0_12px_26px_rgba(239,68,68,0.34),inset_0_1px_0_rgba(255,255,255,0.6),inset_0_-1px_0_rgba(255,255,255,0.15)] hover:[text-shadow:0_1px_1px_rgba(120,20,20,0.25)] dark:border-[#f87171]/45 dark:bg-white/5 dark:text-[#fca5a5] dark:hover:text-white"
            : "border-accent-violet-500/55 bg-white/70 text-accent-violet-600 hover:bg-white dark:border-accent-violet-400/45 dark:bg-white/5 dark:text-accent-violet-300 dark:hover:bg-white/10",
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
        "flex items-center gap-2 bg-accent-violet-50 px-4 py-2 text-sm font-medium text-accent-violet-700 shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:border dark:border-accent-violet-400/20 dark:bg-accent-violet-500/[0.12] dark:text-accent-violet-300 dark:shadow-none dark:hover:bg-accent-violet-500/[0.18] rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none",
        className
      )}
    >
      {children}
    </button>
  );
}
