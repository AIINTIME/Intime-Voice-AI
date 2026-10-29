"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, Check, Code2, Copy, Eye, EyeOff, KeyRound, Webhook } from "lucide-react";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
import { useT } from "@/lib/i18n/language-provider";

const subTabs = [
  { key: "apiKeys", label: "API Keys", href: "/developers/api-keys", icon: KeyRound },
  { key: "webhooks", label: "Webhooks", href: "/developers/webhooks", icon: Webhook },
  { key: "mcp", label: "MCP", href: "/developers/mcp", icon: Boxes },
];

export function DevelopersSubTabs() {
  const t = useT();
  const pathname = usePathname();
  const activeIdx = subTabs.findIndex((tab) => pathname?.startsWith(tab.href));
  const activeHref = activeIdx === -1 ? subTabs[0].href : subTabs[activeIdx].href;

  return (
    <div className="px-4 pt-4">
      <div className="glass-card flex flex-wrap items-center gap-3 p-3">
        {subTabs.map((tab) => {
          const active = tab.href === activeHref;
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-12 min-w-[190px] flex-1 items-center justify-center gap-3 rounded-[14px] border px-6 text-[14px] transition-all duration-200 ease-soft",
                active
                  ? "border-white/35 bg-gradient-accent font-semibold text-white shadow-[0_10px_22px_rgba(37,99,235,0.32)]"
                  : "border-white bg-white/70 font-semibold text-ink shadow-[0_4px_12px_rgba(37,99,235,0.07)] hover:-translate-y-px hover:bg-white dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-none dark:hover:bg-white/10 dark:hover:text-ink-dark"
              )}
            >
              <Icon size={20} />
              {t(`developers.shell.tabs.${tab.key}`, tab.label)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function DevelopersPageHeader({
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
      <TopBar title={title} subtitle={subtitle ?? t("developers.shell.defaultSubtitle", "Developers")} icon={icon ?? <Code2 size={24} />} />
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
        "flex items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(37,99,235,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-200 ease-soft [text-shadow:0_1px_1px_rgba(16,38,74,0.25)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50",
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
        "flex items-center gap-2 rounded-[12px] border border-white bg-white/70 px-3.5 py-2.5 shadow-[0_2px_8px_rgba(37,99,235,0.06)] dark:border-white/10 dark:bg-white/[0.05] dark:shadow-none",
        className
      )}
    >
      {icon && <span className="shrink-0 text-accent-blue-600 dark:text-accent-blue-300">{icon}</span>}
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink dark:text-ink-dark" title={display}>
        {display}
      </code>
      {onToggleReveal && (
        <button
          type="button"
          onClick={onToggleReveal}
          className="shrink-0 rounded-md p-1 text-[#34507c] transition-colors hover:bg-accent-violet-500/10 dark:text-ink-dark-muted dark:hover:bg-white/10"
          aria-label={revealLabel}
          title={revealLabel}
        >
          {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      )}
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 rounded-md p-1 text-[#34507c] transition-colors hover:bg-accent-violet-500/10 dark:text-ink-dark-muted dark:hover:bg-white/10"
        aria-label={copyLabel}
        title={copyLabel}
      >
        {copied ? <Check size={15} className="text-status-success-text dark:text-status-success" /> : <Copy size={15} />}
      </button>
    </div>
  );
}

export function ScopeChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-accent-blue-500/25 bg-accent-blue-500/10 px-3 py-1 text-[12px] font-medium text-accent-blue-700 dark:text-accent-blue-300">
      {children}
    </span>
  );
}
