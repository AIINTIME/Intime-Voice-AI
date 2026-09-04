"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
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
                    "border border-accent-fuchsia-500 bg-accent-fuchsia-500 text-white shadow-md hover:bg-accent-fuchsia-600",
                    "dark:border-accent-fuchsia-500 dark:bg-accent-fuchsia-500 dark:text-white dark:shadow-none dark:hover:bg-accent-fuchsia-600"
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
        "flex items-center gap-2 rounded-xl bg-accent-fuchsia-600 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 dark:shadow-none",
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
