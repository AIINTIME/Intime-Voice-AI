"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { findActiveNavItem, navSections } from "@/config/nav";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

// Maps nav labels to stable i18n keys. Falls back to raw label text if absent.
const NAV_LABEL_KEYS: Record<string, string> = {
  "Dashboard": "sidebar.nav.dashboard",
  "Call History": "sidebar.nav.calls",
  "Contacts": "sidebar.nav.calls.contacts",
  "Outbound Campaigns": "sidebar.nav.calls.outboundCampaigns",
  "Agent Studio": "sidebar.nav.agentStudio",
  "Simulation": "sidebar.nav.simulation",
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

  // Which item owns this page is decided in one place (see findActiveNavItem), so every page inside
  // a section — e.g. all five Agent Studio tabs — keeps that section highlighted.
  const activeHref = useMemo(() => findActiveNavItem(pathname)?.href ?? null, [pathname]);
  const isActive = (href: string) => href === activeHref;

  const toggleLabel = collapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse");

  return (
    <aside
      className={cn(
        "glass-sidebar relative z-20 my-3 ml-3 flex h-[calc(100vh-24px)] shrink-0 flex-col px-3 pb-3 pt-4 transition-[width] duration-300 ease-soft",
        collapsed ? "w-[76px]" : "w-[252px]"
      )}
    >
      {/* Logo + collapse toggle */}
      <div
        className={cn(
          "flex min-h-[56px] shrink-0 items-center justify-between gap-1.5 px-1 pb-4",
          collapsed && "justify-center pb-3"
        )}
      >
        {!collapsed && (
          <div className="relative h-12 w-[166px] shrink-0">
            {/* The green Hi & Hello logo, as on the website. It comes in two versions: dark lettering for the light theme, light lettering for the dark one. */}
            <Image
              src="/brand/hi-hello-logo-nav.png"
              alt="Hi & Hello"
              fill
              sizes="166px"
              className="object-contain object-left dark:hidden"
              priority
            />
            <Image
              src="/brand/hi-hello-logo-footer.png"
              alt="Hi & Hello"
              fill
              sizes="166px"
              className="hidden object-contain object-left dark:block"
              priority
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={cn("sidebar-toggle", collapsed && "!h-10 !w-10")}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          title={toggleLabel}
        >
          {collapsed ? <ChevronsRight size={18} strokeWidth={2.2} /> : <ChevronsLeft size={18} strokeWidth={2.2} />}
        </button>
      </div>

      {/* Nav */}
      <nav className="scrollbar-none flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 py-1">
        {navSections.map((group) => (
          <div key={group.section} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted dark:text-ink-dark-muted">
                {sectionLabel(group.section)}
              </p>
            )}
            {collapsed && <hr className="mx-2 my-1.5 border-0 border-t border-accent-violet-500/15 first:hidden dark:border-white/10" />}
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
                      aria-label={navLabel(item.label)}
                      aria-current={active ? "page" : undefined}
                      className={cn("nav-item", collapsed && "justify-center !px-0 !py-[11px]", active && "is-active")}
                    >
                      <Icon size={19} strokeWidth={1.9} className={cn(active && "text-accent-violet-500 dark:text-accent-violet-300")} />
                      {!collapsed && <span className="flex-1 truncate">{navLabel(item.label)}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
