"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/top-bar";
import { useT } from "@/lib/i18n/language-provider";

export function SecondBrainSubTabs() {
  const t = useT();
  const subTabs = [
    { label: t("secondBrain.shell.tabs.telephoneGpt", "Telephone GPT"), href: "/second-brain/telephone-gpt" },
    { label: t("secondBrain.shell.tabs.promptBuilder", "Prompt Builder"), href: "/second-brain/prompt-builder" },
    { label: t("secondBrain.shell.tabs.personaBuilder", "Persona Builder"), href: "/second-brain/persona-builder" },
    { label: t("secondBrain.shell.tabs.templateBuilders", "Template Builders"), href: "/second-brain/template-builders" },
  ];
  const pathname = usePathname();
  const activeIdx = subTabs.findIndex((tab) => pathname?.startsWith(tab.href));
  const activeHref = activeIdx === -1 ? subTabs[0].href : subTabs[activeIdx].href;

  return (
    <div className="flex h-14 w-full shrink-0 items-stretch bg-graphite px-6">
      {subTabs.map((tab, i) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "relative flex flex-1 items-center justify-center text-sm font-medium transition-colors duration-150 ease-soft",
              i > 0 && "border-l border-white/[0.12]",
              active ? "text-white" : "text-white/60 hover:text-white/90"
            )}
          >
            {tab.label}
            {active && (
              <span className="absolute inset-x-6 -bottom-[1px] h-0.5 rounded-full bg-accent-fuchsia-500" />
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function SecondBrainPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("secondBrain.shell.defaultSubtitle", "Second Brain")} />
      <SecondBrainSubTabs />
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

/** Fuchsia-accented primary button — Second Brain's domain color. New/Save/Create actions only. */
export function FuchsiaButton({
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
        "flex items-center gap-2 rounded-xl bg-accent-fuchsia-600 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  );
}

export function TypeBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent-fuchsia-50 px-2 py-0.5 text-[11px] font-medium text-accent-fuchsia-700 dark:bg-accent-fuchsia-500/15 dark:text-accent-fuchsia-300">
      {children}
    </span>
  );
}

export function UsedByChip({
  count,
  onClick,
}: {
  count: number;
  onClick?: () => void;
}) {
  const t = useT();
  return (
    <button
      onClick={onClick}
      disabled={!onClick || count === 0}
      className="inline-flex items-center rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors enabled:hover:bg-accent-fuchsia-50 enabled:hover:text-accent-fuchsia-700 disabled:cursor-default dark:bg-white/5 dark:text-ink-dark-muted dark:enabled:hover:bg-accent-fuchsia-500/15 dark:enabled:hover:text-accent-fuchsia-300"
    >
      {count} {count === 1 ? t("secondBrain.shell.agentSingular", "agent") : t("secondBrain.shell.agentPlural", "agents")}
    </button>
  );
}
