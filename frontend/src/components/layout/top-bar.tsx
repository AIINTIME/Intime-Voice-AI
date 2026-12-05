"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { LayoutDashboard, type LucideIcon } from "lucide-react";
import { findActiveNavItem } from "@/config/nav";
import { cn } from "@/lib/utils";

// The icon tile beside the page title mirrors the sidebar icon of the section being viewed.
function renderSectionIcon(pathname: string | null) {
  const Icon: LucideIcon = findActiveNavItem(pathname)?.icon ?? LayoutDashboard;
  return <Icon size={22} strokeWidth={2} />;
}

/** The page header inside the glass shell: icon tile + title/subtitle on the left, page actions on the right.
 *  The account controls (search, language, notifications, account) live in the global bar above it. */
export function TopBar({
  title,
  subtitle,
  actions,
  children,
  icon,
  rightClassName,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** Optional icon tile shown beside the title; defaults to the sidebar icon of the current section. */
  icon?: ReactNode;
  /** Optional row rendered inside the header, on the right next to the actions (e.g. section tabs). */
  children?: ReactNode;
  /** Replaces the default sizing of the right-hand block (actions + children), e.g. to give section tabs a wider zone. */
  rightClassName?: string;
}) {
  const pathname = usePathname();

  return (
    <header className="glass-header fade-in relative z-30 shrink-0 px-3.5 py-3 sm:px-[22px] sm:py-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 sm:gap-y-3">
        <div className="flex min-w-full flex-1 items-center gap-3 sm:min-w-[260px] sm:gap-4">
          <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:h-[52px] sm:w-[52px] shadow-[0_10px_24px_rgba(41,123,85,0.18),inset_0_1px_0_#fff]">
            {icon ?? renderSectionIcon(pathname)}
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[26px] lg:text-[30px]">
              {title}
            </h1>
            {subtitle && <p className="mt-1 line-clamp-1 text-[12.5px] text-ink-muted sm:line-clamp-none sm:text-[13.5px]">{subtitle}</p>}
          </div>
        </div>
        <div className={cn("flex max-w-full flex-wrap items-center gap-2 sm:gap-2.5", rightClassName ?? "sm:shrink-0")}>
          {actions}
          {children}
        </div>
      </div>
    </header>
  );
}
