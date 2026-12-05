"use client";

import { useState } from "react";
import { Boxes, Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
import { SectionTabs } from "@/components/layout/section-tabs";
import { useT } from "@/lib/i18n/language-provider";

// Webhooks are not a tab here: they're managed in Integrations (one real engine, one place).
const subTabs = [
  { key: "apiKeys", label: "API Keys", href: "/developers/api-keys", icon: KeyRound },
  { key: "mcp", label: "MCP", href: "/developers/mcp", icon: Boxes },
];

export function DevelopersSubTabs() {
  const t = useT();
  return (
    <SectionTabs
      size="lg"
      tabs={subTabs.map((tab) => ({
        label: t(`developers.shell.tabs.${tab.key}`, tab.label),
        href: tab.href,
        icon: tab.icon,
      }))}
    />
  );
}

/** Every Developers page shares one header titled "Developers" (same label and icon as the sidebar entry) with a
 *  Developers-level description. The tabs fill the right ~58% of the header and switch between API Keys and MCP. */
export function DevelopersPageHeader() {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar
        title={t("sidebar.nav.developers", "Developers")}
        subtitle={t("developers.shell.subtitle", "API keys and MCP connections for the InTime platform.")}
        rightClassName="ml-auto w-[58%] min-w-[400px] shrink-0 max-sm:w-full max-sm:min-w-0 max-sm:shrink"
      >
        <DevelopersSubTabs />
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
        "flex shrink-0 flex-wrap items-center gap-3 border-b border-white/60 bg-white/25 px-4 py-3 sm:px-6",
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

/** Primary action button for the Developers pages (the shared blue gradient). */
export function CyanButton({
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
        "flex items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-200 ease-soft [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  );
}

/**
 * Monospace credential/endpoint display block — copy-to-clipboard.
 * Used for any API key, signing secret, MCP token, or endpoint URL. Never plain table text.
 */
export function CodeBlock({
  value,
  masked,
  onToggleReveal,
  revealed,
  className,
  icon,
}: {
  value: string;
  masked?: string;
  onToggleReveal?: () => void;
  revealed?: boolean;
  className?: string;
  /** Optional leading icon (e.g. a link or key glyph). */
  icon?: React.ReactNode;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const display = masked !== undefined && !revealed ? masked : value;

  const handleCopy = () => {
    navigator.clipboard?.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const revealLabel = revealed
    ? t("developers.shell.codeBlock.hide", "Hide")
    : t("developers.shell.codeBlock.reveal", "Reveal");
  const copyLabel = t("developers.shell.codeBlock.copyToClipboard", "Copy to clipboard");

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-[12px] border border-white bg-white/70 px-3.5 py-2.5 shadow-[0_2px_8px_rgba(41,123,85,0.06)]",
        className
      )}
    >
      {icon && <span className="shrink-0 text-accent-blue-600">{icon}</span>}
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink" title={display}>
        {display}
      </code>
      {onToggleReveal && (
        <button
          type="button"
          onClick={onToggleReveal}
          className="shrink-0 rounded-md p-1 text-[#345746] transition-colors hover:bg-accent-violet-500/10 max-sm:p-2.5"
          aria-label={revealLabel}
          title={revealLabel}
        >
          {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      )}
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 rounded-md p-1 text-[#345746] transition-colors hover:bg-accent-violet-500/10 max-sm:p-2.5"
        aria-label={copyLabel}
        title={copyLabel}
      >
        {copied ? <Check size={15} className="text-status-success-text" /> : <Copy size={15} />}
      </button>
    </div>
  );
}

export function ScopeChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-accent-blue-500/25 bg-accent-blue-500/10 px-3 py-1 text-[12px] font-medium text-accent-blue-700">
      {children}
    </span>
  );
}
