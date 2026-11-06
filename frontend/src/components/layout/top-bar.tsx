"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { LayoutDashboard, type LucideIcon } from "lucide-react";
import { findActiveNavItem } from "@/config/nav";

// The icon tile beside the page title mirrors the sidebar icon of the section being viewed.
function renderSectionIcon(pathname: string | null) {
  const Icon: LucideIcon = findActiveNavItem(pathname)?.icon ?? LayoutDashboard;
  return <Icon size={22} strokeWidth={2} />;
}

/** The page header inside the glass shell: icon tile + title/subtitle on the left, page actions on the right.
 *  The account controls (search, language, notifications, theme, account) live in the global bar above it. */
export function TopBar({
  title,
  subtitle,
  actions,
  children,
  icon,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** Optional icon tile shown beside the title; defaults to the sidebar icon of the current section. */
  icon?: ReactNode;
  /** Optional row rendered inside the header, on the right next to the actions (e.g. section tabs). */
  children?: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <header className="glass-header fade-in relative z-30 shrink-0 px-[22px] py-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-[260px] flex-1 items-center gap-4">
          <span className="glass-tile flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-[0_10px_24px_rgba(37,99,235,0.18),inset_0_1px_0_#fff] dark:shadow-none">
            {icon ?? renderSectionIcon(pathname)}
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-[30px] font-bold leading-[1.1] tracking-[-0.03em] text-ink dark:text-ink-dark">
              {title}
            </h1>
            {subtitle && <p className="mt-1 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{subtitle}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {actions}
          {children}
        </div>
      </div>
    </header>
  );
}
