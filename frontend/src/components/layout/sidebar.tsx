"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { findActiveNavItem, navSections } from "@/config/nav";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPath, pageHome } from "@/lib/auth/roles";
import { pageForPath } from "@/lib/auth/pages";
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
  const { user } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const navLabel = (label: string) => t(NAV_LABEL_KEYS[label] ?? `sidebar.nav.${label}`, label);
  const sectionLabel = (label: string) =>
    t(SECTION_LABEL_KEYS[label] ?? `sidebar.section.${label}`, label);

  // Which item owns this page is decided in one place (see findActiveNavItem), so every page inside
  // a section — e.g. all five Agent Studio tabs — keeps that section highlighted.
  const activeHref = useMemo(() => findActiveNavItem(pathname)?.href ?? null, [pathname]);
  const isActive = (href: string) => href === activeHref;

  // Only the pages this person may open (an Admin: all of them), each linking to the first of its sub-pages they may open.
  // The server enforces it too; this just hides the rest.
  const visibleSections = useMemo(
    () =>
      navSections
        .map((group) => ({
          ...group,
          items: group.items.flatMap((item) => {
            const navHref = "href" in item ? item.href : item.children[0].href;
            const page = pageForPath(navHref);
            const target = page ? pageHome(user, page) : canOpenPath(user, navHref) ? navHref : null;
            return target ? [{ item, navHref, target }] : [];
          }),
        }))
        .filter((group) => group.items.length > 0),
    [user]
  );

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
            {/* The green Hi & Hello logo, as on the website. */}
            <Image
              src="/brand/hi-hello-logo-nav.png"
              alt="Hi & Hello"
              fill
              sizes="166px"
              className="object-contain object-left"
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
        {visibleSections.map((group) => (
          <div key={group.section} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                {sectionLabel(group.section)}
              </p>
            )}
            {collapsed && <hr className="mx-2 my-1.5 border-0 border-t border-accent-violet-500/15 first:hidden" />}
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ item, navHref, target }) => {
                const active = isActive(navHref);
                const Icon = item.icon;
                return (
                  <li key={item.label}>
                    <Link
                      href={target}
                      title={collapsed ? navLabel(item.label) : undefined}
                      aria-label={navLabel(item.label)}
                      aria-current={active ? "page" : undefined}
                      className={cn("nav-item", collapsed && "justify-center !px-0 !py-[11px]", active && "is-active")}
                    >
                      <Icon size={19} strokeWidth={1.9} className={cn(active && "text-accent-violet-500")} />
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
