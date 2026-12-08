"use client";

import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
import { SectionTabs } from "@/components/layout/section-tabs";
import { useT } from "@/lib/i18n/language-provider";
import { useAccess } from "@/lib/auth/use-access";

export function SecondBrainSubTabs() {
  const t = useT();
  const { canView } = useAccess();
  // Each tab is a sub-page an Admin gives access to; only the ones this person may open are shown.
  const tabs = [
    { sub: "second_brain.telephone_gpt", label: t("secondBrain.shell.tabs.telephoneGpt", "Telephone GPT"), href: "/second-brain/telephone-gpt" },
    { sub: "second_brain.prompt_builder", label: t("secondBrain.shell.tabs.promptBuilder", "Prompt Builder"), href: "/second-brain/prompt-builder" },
    { sub: "second_brain.persona_builder", label: t("secondBrain.shell.tabs.personaBuilder", "Persona Builder"), href: "/second-brain/persona-builder" },
    { sub: "second_brain.template_builders", label: t("secondBrain.shell.tabs.templateBuilders", "Template Builders"), href: "/second-brain/template-builders" },
  ].filter((tab) => canView(tab.sub));
  return <SectionTabs tabs={tabs.map(({ label, href }) => ({ label, href }))} />;
}

export function SecondBrainPageHeader({
  title,
  subtitle,
  icon,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("secondBrain.shell.defaultSubtitle", "Second Brain")} icon={icon}>
        <SecondBrainSubTabs />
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
        "flex shrink-0 flex-wrap items-center gap-2.5 border-b border-white/60 bg-white/25 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3",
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

/** Primary action button (blue gradient, like the rest of the app). New/Save/Create actions only. */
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
        "flex items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-200 ease-soft [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10",
        className
      )}
    >
      {children}
    </button>
  );
}

export function TypeBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent-violet-50 px-2 py-0.5 text-[11px] font-medium text-accent-violet-700">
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
      className="inline-flex items-center rounded-full bg-ink/5 px-2 py-0.5 text-[11px] max-sm:min-h-10 max-sm:px-3.5 font-medium text-ink-muted transition-colors enabled:hover:bg-accent-violet-50 enabled:hover:text-accent-violet-700 disabled:cursor-default"
    >
      {count} {count === 1 ? t("secondBrain.shell.agentSingular", "agent") : t("secondBrain.shell.agentPlural", "agents")}
    </button>
  );
}
