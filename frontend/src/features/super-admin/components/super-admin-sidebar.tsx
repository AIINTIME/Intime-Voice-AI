"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight, LayoutDashboard } from "lucide-react";
import { SUPER_ADMIN_PATH } from "@/lib/auth/roles";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** Sidebar of the Super Admin dashboard: same look as the app sidebar (shared glass and nav-item styles), its own short
 *  menu. Add entries here as the Super Admin pages are built. */
export function SuperAdminSidebar() {
  const pathname = usePathname();
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  const toggleLabel = collapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse");
  const sections = [
    {
      title: t("sidebar.section.overview", "Overview"),
      items: [{ label: t("sidebar.nav.dashboard", "Dashboard"), href: SUPER_ADMIN_PATH, icon: LayoutDashboard }],
    },
  ];

  return (
    <aside
      className={cn(
        "glass-sidebar relative z-20 my-3 ml-3 flex h-[calc(100vh-24px)] shrink-0 flex-col px-3 pb-3 pt-4 transition-[width] duration-300 ease-soft",
        collapsed ? "w-[76px]" : "w-[252px]"
      )}
    >
      <div className={cn("flex min-h-[56px] shrink-0 items-center justify-between gap-1.5 px-1 pb-4", collapsed && "justify-center pb-3")}>
        {!collapsed && (
          <div className="relative h-12 w-[166px] shrink-0">
            <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="166px" className="object-contain object-left" priority />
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

      <nav className="scrollbar-none flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 py-1">
        {sections.map((group) => (
          <div key={group.title} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{group.title}</p>
            )}
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ label, href, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      title={collapsed ? label : undefined}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={cn("nav-item", collapsed && "justify-center !px-0 !py-[11px]", active && "is-active")}
                    >
                      <Icon size={19} strokeWidth={1.9} className={cn(active && "text-accent-violet-500")} />
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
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
