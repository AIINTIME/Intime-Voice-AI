"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { navSections } from "@/config/nav";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

// Maps nav labels to stable i18n keys. Falls back to raw label text if absent.
const NAV_LABEL_KEYS: Record<string, string> = {
  "Dashboard": "sidebar.nav.dashboard",
  "Calls": "sidebar.nav.calls",
  "Contacts": "sidebar.nav.calls.contacts",
  "Outbound Campaigns": "sidebar.nav.calls.outboundCampaigns",
  "SIP Trunk": "sidebar.nav.calls.sipTrunk",
  "Agent Studio": "sidebar.nav.agentStudio",
  "Evaluations": "sidebar.nav.evaluations",
  "Integrations": "sidebar.nav.integrations",
  "Developers": "sidebar.nav.developers",
  "Second Brain": "sidebar.nav.secondBrain",
  "Widgets": "sidebar.nav.widgets",
  "Campaign Management": "sidebar.nav.campaignManagement",
  "Customer Support": "sidebar.nav.customerSupport",
  "Settings": "sidebar.nav.settings",
};

const SECTION_LABEL_KEYS: Record<string, string> = {
  "Overview": "sidebar.section.overview",
  "Build": "sidebar.section.build",
  "Engage": "sidebar.section.engage",
  "Optimize": "sidebar.section.optimize",
  "Account": "sidebar.section.account",
};

export function Sidebar() {
  const pathname = usePathname();
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  const navLabel = (label: string) => t(NAV_LABEL_KEYS[label] ?? `sidebar.nav.${label}`, label);
  const sectionLabel = (label: string) =>
    t(SECTION_LABEL_KEYS[label] ?? `sidebar.section.${label}`, label);

  // Some nav items share a URL prefix (e.g. "Calls" -> /calls, "Contacts" -> /calls/contacts)
  // as sibling pages rather than parent/child, so prefix matching alone would light up
  // both at once. Only the longest (most specific) matching href wins.
  const activeHref = useMemo(() => {
    const hrefs = navSections.flatMap((group) =>
      group.items.map((item) => ("href" in item ? item.href : item.children[0].href))
    );
    const matches = hrefs.filter((href) =>
      href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(href + "/")
    );
    return matches.reduce<string | null>(
      (longest, href) => (longest === null || href.length > longest.length ? href : longest),
      null
    );
  }, [pathname]);
  const isActive = (href: string) => href === activeHref;

  return (
    <aside
      className={cn(
        "relative z-20 flex h-screen shrink-0 flex-col border-r border-black/10 bg-white/70 backdrop-blur-xl transition-all duration-300 ease-soft",
        "dark:border-white/5 dark:bg-white/[0.03]",
        collapsed ? "w-[76px]" : "w-[262px]"
      )}
    >
      {/* Logo */}
      <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
        {collapsed ? (
          <div className="relative h-9 w-9 shrink-0">
            <Image
              src="/brand/intime-mark.png"
              alt={t("sidebar.brand", "InTime Voice AI")}
              fill
              sizes="36px"
              className="object-contain"
              priority
            />
          </div>
        ) : (
          <div className="relative h-8 w-[168px] shrink-0">
            <Image
              src="/brand/intime-logo.png"
              alt={t("sidebar.brand", "InTime Voice AI")}
              fill
              sizes="168px"
              className="object-contain object-left"
              priority
            />
          </div>
        )}
      </div>

      {/* Live status pill — voice platforms are real-time; show something is running */}
      <div className={cn("shrink-0 px-3 pb-2", collapsed && "px-0 flex justify-center")}>
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border border-status-success/25 bg-status-success/10 px-3 py-2",
            collapsed && "h-9 w-9 justify-center px-0"
          )}
          title="3 agents live"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-status-success opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-status-success" />
          </span>
          {!collapsed && (
            <span className="text-xs font-medium text-status-success-text dark:text-status-success">
              3 agents live
            </span>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav className="scrollbar-none flex-1 overflow-y-auto px-3 py-1">
        {navSections.map((group) => (
          <div key={group.section} className="mb-1.5">
            {!collapsed && (
              <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted/55 dark:text-ink-dark-muted/50">
                {sectionLabel(group.section)}
              </p>
            )}
            {collapsed && <div className="mx-3 my-2 h-px bg-ink/8 dark:bg-white/8 first:hidden" />}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const href = "href" in item ? item.href : item.children[0].href;
                const active = isActive(href);
                const Icon = item.icon;
                return (
                  <li key={item.label}>
                    <Link
                      href={href}
                      title={collapsed ? navLabel(item.label) : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ease-soft",
                        collapsed && "justify-center px-0",
                        active
                          ? "bg-gradient-accent-soft text-accent-violet-600 dark:text-accent-violet-300"
                          : "text-ink-muted hover:bg-ink/[0.04] hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/[0.05] dark:hover:text-ink-dark"
                      )}
                    >
                      {/* left accent bar on active */}
                      {active && (
                        <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent-violet-500" />
                      )}
                      <Icon
                        size={20}
                        className={cn(!active && "opacity-70 group-hover:opacity-100")}
                        strokeWidth={active ? 2.4 : 2}
                      />
                      {!collapsed && <span className="truncate">{navLabel(item.label)}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer: collapse toggle */}
      <div className="shrink-0 border-t border-ink/10 p-3 dark:border-white/10">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-base py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
        >
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          {!collapsed && <span>{t("sidebar.collapse", "Collapse")}</span>}
        </button>
      </div>
    </aside>
  );
}
