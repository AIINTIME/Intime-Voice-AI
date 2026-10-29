"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageTabs({
  tabs,
}: {
  tabs: { label: string; content: ReactNode }[];
}) {
  const [active, setActive] = useState(0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="glass-pill flex w-fit shrink-0 gap-1 rounded-[14px] p-1">
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            onClick={() => setActive(i)}
            className={cn(
              "rounded-[11px] px-4 py-2 text-sm font-semibold transition-all duration-200 ease-soft",
              active === i
                ? "bg-gradient-accent text-white shadow-[0_8px_18px_rgba(37,99,235,0.32),inset_0_1px_0_rgba(255,255,255,0.4)]"
                : "text-ink-muted hover:bg-white/60 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="mt-4 min-h-0 flex-1">{tabs[active].content}</div>
    </div>
  );
}
