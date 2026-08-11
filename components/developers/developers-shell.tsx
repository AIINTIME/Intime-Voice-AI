"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/top-bar";
import { useT } from "@/lib/i18n/language-provider";

const subTabs = [
  { key: "apiKeys", label: "API Keys", href: "/developers/api-keys" },
  { key: "webhooks", label: "Webhooks", href: "/developers/webhooks" },
  { key: "mcp", label: "MCP", href: "/developers/mcp" },
];

export function DevelopersSubTabs() {
  const t = useT();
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
            {t(`developers.shell.tabs.${tab.key}`, tab.label)}
            {active && (
              <span className="absolute inset-x-6 -bottom-[1px] h-0.5 rounded-full bg-accent-cyan-500" />
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function DevelopersPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("developers.shell.defaultSubtitle", "Developers")} />
      <DevelopersSubTabs />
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

/** Cyan-accented primary button — Developers' domain color. Generate/Add/primary actions only. */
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
        "flex items-center gap-2 rounded-xl bg-accent-cyan-500 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  );
}

/**
 * Monospace credential/endpoint display block — graphite-bordered, copy-to-clipboard.
 * Used for any API key, signing secret, MCP token, or endpoint URL. Never plain table text.
 */
export function CodeBlock({
  value,
  masked,
  onToggleReveal,
  revealed,
  className,
}: {
  value: string;
  masked?: string;
  onToggleReveal?: () => void;
  revealed?: boolean;
  className?: string;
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
        "flex items-center gap-2 rounded-lg border border-graphite/20 bg-graphite/[0.04] px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]",
        className
      )}
    >
      <code className="min-w-0 flex-1 truncate font-mono text-xs text-graphite dark:text-ink-dark" title={display}>
        {display}
      </code>
      {onToggleReveal && (
        <button
          onClick={onToggleReveal}
          className="shrink-0 rounded-md p-1 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          aria-label={revealLabel}
          title={revealLabel}
        >
          {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      )}
      <button
        onClick={handleCopy}
        className="shrink-0 rounded-md p-1 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
        aria-label={copyLabel}
        title={copyLabel}
      >
        {copied ? <Check size={13} className="text-status-success-text dark:text-status-success" /> : <Copy size={13} />}
      </button>
    </div>
  );
}

export function ScopeChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent-cyan-50 px-2 py-0.5 text-[11px] font-medium text-accent-cyan-700 dark:bg-accent-cyan-500/15 dark:text-accent-cyan-300">
      {children}
    </span>
  );
}
