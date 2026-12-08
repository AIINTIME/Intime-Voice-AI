"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SettingsTabs({
  tabs,
}: {
  tabs: { label: string; content: ReactNode }[];
}) {
  const [active, setActive] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);

  // On phones the tabs are one swipeable row: keep the active tab in view (centred).
  useEffect(() => {
    const bar = barRef.current;
    const btn = bar?.children[active] as HTMLElement | undefined;
    if (!bar || !btn || bar.scrollWidth <= bar.clientWidth) return;
    const left = btn.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft;
    bar.scrollTo({ left: left - (bar.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={barRef}
        className="scrollbar-none flex shrink-0 gap-1 overflow-x-auto rounded-xl bg-base p-1 shadow-neu-pressed sm:flex-wrap sm:overflow-visible"
      >
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            onClick={() => setActive(i)}
            className={cn(
              "rounded-lg px-3.5 py-2 text-sm font-medium transition-all duration-200 ease-soft max-sm:min-h-10 max-sm:shrink-0 max-sm:whitespace-nowrap",
              active === i
                ? "bg-gradient-settings text-white shadow-neu-raised-sm"
                : "text-ink-muted hover:text-ink"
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
