"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { Check, ChevronDown, ListFilter, Pencil } from "lucide-react";
import { agentCategories, tintStyles } from "@mock/agent-studio/categories";
import { headerButtonCls } from "@/features/calls/components/calls-glass";
import { cn } from "@/lib/utils";
import { useMenuPresence } from "@/lib/use-menu-presence";

/** Filter values: every agent, one Agent Studio category (its label), or the Other group (no category, or one the user typed). */
export const FILTER_ALL = "all";
export const FILTER_OTHER = "__other__";

/** Category dropdown for the Virtual Agents header. Same logos and colours as Agent Studio's category list, with a count per category. */
export function CategoryFilter({
  value,
  onChange,
  counts,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Agents per filter value, so the list shows how many each category holds. */
  counts: Record<string, number>;
}) {
  const { open, mounted, hide, toggle } = useMenuPresence(160);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) hide();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, hide]);

  const current = agentCategories.find((c) => c.label === value) ?? null;
  const label = value === FILTER_ALL ? "All categories" : value === FILTER_OTHER ? "Other" : (current?.label ?? "All categories");

  const pick = (v: string) => {
    onChange(v);
    hide();
  };

  const row = (key: string, selected: boolean, onClick: () => void, tile: React.ReactNode, title: string, hint: string | null, count: number, i: number) => (
    <li key={key} role="none" className="menu-item" style={{ "--i": i } as CSSProperties}>
      <button
        type="button"
        role="option"
        aria-selected={selected}
        onClick={onClick}
        className={cn("flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors hover:bg-[#12a46f]/10", selected && "bg-[#12a46f]/10")}
      >
        {tile}
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-[15px] font-medium text-ink">{title}</span>
          {hint && <span className="truncate text-[12.5px] text-ink-muted">{hint}</span>}
        </span>
        <span className="shrink-0 rounded-full bg-ink/5 px-2.5 py-0.5 text-[12.5px] tabular-nums text-ink-muted">{count}</span>
        {selected && <Check size={16} className="shrink-0 text-[#12a46f]" />}
      </button>
    </li>
  );

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by category"
        onClick={toggle}
        className={cn(headerButtonCls, value !== FILTER_ALL && "!border-[#8fcfae] !bg-[#e8f7ef] text-[#0b6b45]")}
      >
        <ListFilter size={15} />
        <span className="max-w-[170px] truncate">{value === FILTER_ALL ? "Category: All" : label}</span>
        <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
      </button>

      {mounted && (
        <ul
          data-state={open ? "open" : "closed"}
          role="listbox"
          aria-label="Agent category"
          className="menu-pop scrollbar-thin absolute right-0 top-full z-50 mt-1.5 max-h-[380px] w-[350px] scroll-smooth overflow-y-auto overscroll-contain rounded-[14px] border border-[#d9e8df] bg-white p-1.5 shadow-glass-lg max-sm:fixed max-sm:inset-x-3 max-sm:top-auto max-sm:w-auto"
        >
          {row(
            FILTER_ALL,
            value === FILTER_ALL,
            () => pick(FILTER_ALL),
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ec] text-[#0f7a52]">
              <ListFilter size={19} />
            </span>,
            "All categories",
            null,
            counts[FILTER_ALL] ?? 0,
            0,
          )}
          {agentCategories.map((c, idx) => {
            const Icon = c.icon;
            return row(
              c.label,
              value === c.label,
              () => pick(c.label),
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tintStyles[c.tint].soft)}>
                <Icon size={19} />
              </span>,
              c.label,
              c.hint,
              counts[c.label] ?? 0,
              idx + 1,
            );
          })}
          <li role="none" className="mt-1 border-t border-ink/10 pt-1">
            <ul role="none">
              {row(
                FILTER_OTHER,
                value === FILTER_OTHER,
                () => pick(FILTER_OTHER),
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e6ece9] text-[#4a6558]">
                  <Pencil size={19} />
                </span>,
                "Other",
                "No category, or your own",
                counts[FILTER_OTHER] ?? 0,
                agentCategories.length + 1,
              )}
            </ul>
          </li>
        </ul>
      )}
    </div>
  );
}
