"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { LayoutDashboard, type LucideIcon } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { findActiveNavItem } from "@/config/nav";
import { usesGlobalBar } from "@/config/shell";

// The icon tile beside the page title mirrors the sidebar icon of the section being viewed.
function renderSectionIcon(pathname: string | null) {
  const Icon: LucideIcon = findActiveNavItem(pathname)?.icon ?? LayoutDashboard;
  return <Icon size={22} strokeWidth={2} />;
}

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
  /** Optional icon tile shown beside the title in the global-bar variant. */
  icon?: ReactNode;
  /** Optional row rendered inside the header, under the title (e.g. section tabs). */
  children?: ReactNode;
}) {
  const pathname = usePathname();
  const embedded = usesGlobalBar(pathname);

  // Pages under the global top bar: the account controls live up there, so this header is just
  // the page title on the left and its tabs/actions on the right.
  if (embedded) {
    return (
      <header className="glass-header fade-in relative z-30 shrink-0 px-[22px] py-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-[260px] flex-1 items-center gap-4">
            {icon && (
              <span className="glass-tile flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-[0_10px_24px_rgba(37,99,235,0.18),inset_0_1px_0_#fff] dark:shadow-none">
                {icon}
              </span>
            )}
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


  return (
    <header className="glass-header fade-in relative z-30 shrink-0 px-6 py-3.5">
      <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="glass-tile flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-[0_10px_24px_rgba(37,99,235,0.18),inset_0_1px_0_#fff] dark:shadow-none">
          {renderSectionIcon(pathname)}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-display text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink dark:text-ink-dark">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {actions}

        <ThemeToggle />

        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-accent text-[13px] font-bold text-white shadow-[0_6px_14px_rgba(37,99,235,0.35),0_0_0_3px_rgba(255,255,255,0.8)] dark:shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_3px_rgba(255,255,255,0.12)]">
          MC
        </div>
      </div>
      </div>
      {children && <div className="mt-3.5">{children}</div>}
    </header>
  );
}
