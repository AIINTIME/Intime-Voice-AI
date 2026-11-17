"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Pill-style section tabs shown in the page header (right side). The tab whose href is the longest
 *  prefix of the current path is active; the first tab is the fallback. */
export function SectionTabs({ tabs }: { tabs: { label: string; href: string }[] }) {
  const pathname = usePathname();
  const active =
    tabs
      .filter((tab) => pathname === tab.href || pathname?.startsWith(tab.href + "/"))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? tabs[0].href;

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            "flex h-10 items-center justify-center whitespace-nowrap rounded-xl border px-4 text-[13.5px] transition-all duration-200 ease-soft",
            tab.href === active
              ? "border-white/35 bg-gradient-accent font-semibold text-white shadow-[0_10px_22px_rgba(41,123,85,0.32)]"
              : "border-white bg-white/70 font-medium text-ink shadow-[0_4px_12px_rgba(41,123,85,0.07)] hover:-translate-y-px hover:bg-white dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:shadow-none dark:hover:bg-white/10 dark:hover:text-ink-dark"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
