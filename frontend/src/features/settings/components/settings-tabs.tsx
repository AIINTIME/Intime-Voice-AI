"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SettingsTabs({
  tabs,
  initialId,
}: {
  tabs: { id?: string; label: string; content: ReactNode; icon?: ReactNode }[];
  /** The tab to open first (from a link such as /settings?tab=database-setup). Unknown or missing: the first tab. */
  initialId?: string | null;
}) {
  const [active, setActive] = useState(() => Math.max(0, initialId ? tabs.findIndex((tab) => tab.id === initialId) : 0));
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const current = Math.min(active, tabs.length - 1);

  // The green highlight slides to the chosen tab. It is the last child of the bar, so the buttons keep their indexes.
  useLayoutEffect(() => {
    const place = () => {
      const btn = barRef.current?.children[current] as HTMLElement | undefined;
      if (btn) setPill({ left: btn.offsetLeft, width: btn.offsetWidth });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [current, tabs.length]);

  // On phones the tabs are one swipeable row: keep the active tab in view (centred).
  useEffect(() => {
    const bar = barRef.current;
    const btn = bar?.children[current] as HTMLElement | undefined;
    if (!bar || !btn || bar.scrollWidth <= bar.clientWidth) return;
    const left = btn.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft;
    bar.scrollTo({ left: left - (bar.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
  }, [current]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={barRef}
        className="scrollbar-none relative flex shrink-0 flex-nowrap gap-1 overflow-x-auto rounded-xl bg-base p-1 shadow-neu-pressed"
      >
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            onClick={() => setActive(i)}
            className={cn(
              "relative z-10 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium transition-colors duration-300 ease-soft max-sm:min-h-10 xl:flex-1 xl:justify-center xl:px-2",
              current === i ? "text-white" : "text-ink-muted hover:text-ink"
            )}
          >
            {tab.icon && <span className={cn("shrink-0 transition-transform duration-300 ease-soft", current === i ? "scale-110 opacity-100" : "opacity-90")}>{tab.icon}</span>}
            {tab.label}
          </button>
        ))}
        {pill && (
          <span
            aria-hidden="true"
            className="settings-tab-pill pointer-events-none absolute bottom-1 top-1 rounded-lg bg-gradient-settings shadow-neu-raised-sm"
            style={{ left: pill.left, width: pill.width }}
          />
        )}
      </div>
      {/* keyed by the tab, so each switch plays the entrance again */}
      <div key={current} className="settings-tab-panel mt-2 flex min-h-0 flex-1 flex-col">
        {tabs[current].content}
      </div>
    </div>
  );
}
