"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Pill-style section tabs shown in the page header (right side). The tab whose href is the longest
 *  prefix of the current path is active; the first tab is the fallback. */
export function SectionTabs({
  tabs,
  size = "md",
}: {
  tabs: { label: string; href: string; icon?: LucideIcon }[];
  /** "lg" gives bigger, wider tabs (used by Developers). */
  size?: "md" | "lg";
}) {
  const pathname = usePathname();
  const active =
    tabs
      .filter((tab) => pathname === tab.href || pathname?.startsWith(tab.href + "/"))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? tabs[0].href;

  // On a phone the tabs sit in one row you can swipe; keep the open tab in view.
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rowRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  return (
    <div ref={rowRef} className="scrollbar-none flex w-full items-center gap-2 max-sm:-mx-1 max-sm:overflow-x-auto max-sm:px-1 max-sm:pb-1 sm:flex-wrap">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === active ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center justify-center whitespace-nowrap rounded-xl border transition-all duration-200 ease-soft sm:shrink",
            size === "lg" ? "h-11 gap-2 px-5 text-[14px] sm:h-12 sm:min-w-[190px] sm:flex-1 sm:gap-2.5 sm:px-8 sm:text-[15px]" : "h-10 gap-2 px-4 text-[13.5px]",
            tab.href === active
              ? "border-white/35 bg-gradient-accent font-semibold text-white shadow-[0_10px_22px_rgba(41,123,85,0.32)]"
              : "border-white bg-white/70 font-medium text-ink shadow-[0_4px_12px_rgba(41,123,85,0.07)] hover:-translate-y-px hover:bg-white"
          )}
        >
          {tab.icon && <tab.icon size={size === "lg" ? 20 : 16} />}
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
