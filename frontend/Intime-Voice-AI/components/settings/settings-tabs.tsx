"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SettingsTabs({
  tabs,
}: {
  tabs: { label: string; content: ReactNode }[];
}) {
  const [active, setActive] = useState(0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap gap-1 rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            onClick={() => setActive(i)}
            className={cn(
              "rounded-lg px-3.5 py-2 text-sm font-medium transition-all duration-200 ease-soft",
              active === i
                ? "bg-gradient-settings text-white shadow-neu-raised-sm dark:shadow-none"
                : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="mt-4 flex min-h-0 flex-1 flex-col">{tabs[active].content}</div>
    </div>
  );
}
