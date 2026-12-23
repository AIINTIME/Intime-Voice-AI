"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { findActiveNavItem, navSections } from "@/config/nav";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPath, isPathLockedForTestAdmin, isTestAdmin, pageHome } from "@/lib/auth/roles";
import { useShowTestAdminLocked } from "@/lib/auth/test-admin-gate";
import { pageDefaultHome, pageForPath } from "@/lib/auth/pages";
import { useT } from "@/lib/i18n/language-provider";
import { useIsDesktop, useMobileNav } from "@/components/layout/mobile-nav";
import { useSidebarCollapseRequested } from "@/components/layout/sidebar-collapse";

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
  "Virtual Agents": "sidebar.nav.virtualAgents",
  "Second Brain": "sidebar.nav.secondBrain",
  "Widgets": "sidebar.nav.widgets",
  "Campaign Management": "sidebar.nav.campaignManagement",
  "Customer Support": "sidebar.nav.customerSupport",
  "Settings": "sidebar.nav.settings",
  "Audit Logs": "sidebar.nav.auditLogs",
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
  const showLocked = useShowTestAdminLocked();
  const [collapsedPref, setCollapsed] = useState(false);
  const isDesktop = useIsDesktop();
  const { open: drawerOpen, setOpen: setDrawerOpen } = useMobileNav();
  // A page can temporarily fold the sidebar (see sidebar-collapse.ts); the user's own choice comes back afterwards.
  const collapseRequested = useSidebarCollapseRequested();
  // When that request ends (e.g. Done on the Dashboard's Add KPI panel) the sidebar always opens back up.
  const [wasRequested, setWasRequested] = useState(false);
  if (collapseRequested !== wasRequested) {
    setWasRequested(collapseRequested);
    if (!collapseRequested) setCollapsed(false);
  }
  // The icon-only rail is a desktop feature. In the phone drawer the sidebar always shows its labels.
  const collapsed = (collapsedPref || collapseRequested) && isDesktop;
  // Swipe left on the open drawer to close it.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const navLabel = (label: string) => t(NAV_LABEL_KEYS[label] ?? `sidebar.nav.${label}`, label);
  const sectionLabel = (label: string) =>
    t(SECTION_LABEL_KEYS[label] ?? `sidebar.section.${label}`, label);

  // Which item owns this page is decided in one place (see findActiveNavItem), so every page inside
  // a section — e.g. all five Agent Studio tabs — keeps that section highlighted.
  const activeHref = useMemo(() => findActiveNavItem(pathname)?.href ?? null, [pathname]);
  const isActive = (href: string) => href === activeHref;

  // Only the pages this person may open (an Admin: all of them), each linking to the first of its sub-pages they may open.
  // The server enforces it too; this just hides the rest.
  //
  // A test_admin account skips that access check entirely: its menu is fixed by the role (five pages open, everything
  // else locked), not by whatever per-user access record the backend happens to have on file for this account — if that
  // record were missing or incomplete (as it was for Dashboard on a real test account), the page must still show up and
  // still work, not quietly disappear. `pageDefaultHome` is the route with no access check; `locked` decides whether
  // clicking it navigates or pops up instead.
  const testAdmin = isTestAdmin(user);
  const visibleSections = useMemo(
    () =>
      navSections
        .map((group) => ({
          ...group,
          items: group.items.flatMap((item) => {
            const navHref = "href" in item ? item.href : item.children[0].href;
            const page = pageForPath(navHref);
            const target =
              page && testAdmin ? pageDefaultHome(page) : page ? pageHome(user, page) : canOpenPath(user, navHref) ? navHref : null;
            // Path-based, not page-key-based: catches a page with no PageKey too (e.g. Usage), which a key lookup
            // would never see.
            const locked = isPathLockedForTestAdmin(user, navHref);
            return target ? [{ item, navHref, target, locked }] : [];
          }),
        }))
        .filter((group) => group.items.length > 0),
    [user]
  );

  const toggleLabel = collapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse");

  const closeLabel = t("sidebar.close", "Close menu");

  return (
    <>
      {/* Phone only: dims the page behind the open drawer; tap it to close. */}
      <div
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
        className={cn(
          "fixed inset-0 z-40 bg-[#0d1b15]/45 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden",
          drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      />
    <aside
      id="app-sidebar"
      aria-label={t("sidebar.label", "Main navigation")}
      onTouchStart={(e) => {
        const p = e.touches[0];
        touchStart.current = { x: p.clientX, y: p.clientY };
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start || !drawerOpen) return;
        const p = e.changedTouches[0];
        if (start.x - p.clientX > 60 && Math.abs(p.clientY - start.y) < 50) setDrawerOpen(false);
      }}
      className={cn(
        "glass-sidebar flex shrink-0 flex-col px-3 pb-3 pt-4",
        // Phone and tablet: a fixed drawer that slides in from the left. `invisible` while closed keeps its links out of the tab order.
        "fixed inset-y-0 left-0 z-50 h-dvh w-[min(300px,86vw)] transition-[transform,visibility] duration-300 ease-soft",
        drawerOpen ? "translate-x-0 shadow-[0_24px_60px_rgba(13,27,21,0.35)]" : "invisible -translate-x-full",
        // Desktop: a floating panel in the page flow that can collapse to an icon rail.
        "lg:visible lg:relative lg:inset-auto lg:z-20 lg:my-3 lg:ml-3 lg:h-[calc(100vh-24px)] lg:translate-x-0 lg:shadow-none lg:transition-[width] lg:duration-300",
        collapsed ? "lg:w-[76px]" : "lg:w-[252px]"
      )}
    >
      {/* Logo + collapse toggle (desktop) / close button (phone) */}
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
          onClick={() => setDrawerOpen(false)}
          className="sidebar-toggle !h-10 !w-10 lg:hidden"
          aria-label={closeLabel}
          title={closeLabel}
        >
          <ChevronsLeft size={18} strokeWidth={2.2} />
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          // While a page is holding the sidebar folded, the toggle does nothing (it must not change the saved choice behind the scenes).
          disabled={collapseRequested}
          className={cn("sidebar-toggle hidden lg:grid", collapsed && "!h-10 !w-10", collapseRequested && "cursor-default opacity-60")}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          title={toggleLabel}
        >
          {collapsed ? <ChevronsRight size={18} strokeWidth={2.2} /> : <ChevronsLeft size={18} strokeWidth={2.2} />}
        </button>
      </div>

      {/* Nav */}
      <nav className="scrollbar-none flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 pb-16 pt-1">
        {visibleSections.map((group) => (
          <div key={group.section} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                {sectionLabel(group.section)}
              </p>
            )}
            {collapsed && <hr className="mx-2 my-1.5 border-0 border-t border-accent-violet-500/15 first:hidden" />}
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ item, navHref, target, locked }) => {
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
                      onClick={(e) => {
                        if (locked) {
                          e.preventDefault();
                          showLocked();
                          return;
                        }
                        setDrawerOpen(false);
                      }}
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
    </>
  );
}
