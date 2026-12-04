"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMenuPresence } from "@/lib/use-menu-presence";

/** A `disabled` option is shown greyed out and cannot be picked. */
export type FilterOption = string | { value: string; label: string; disabled?: boolean };

/** Pill dropdown. Options are plain strings (the string is the value) or { value, label } pairs.
 *  `fixedWidth` (for example "w-[210px]") locks the button and list to one size; long labels are cut with an ellipsis. `tall` uses the 52px height of the page header fields. */
export function FilterSelect({ value, onChange, options, label, icon, className, fixedWidth, tall, toneClass, openUp, buttonLabel, rootClassName }: { value: string; onChange: (v: string) => void; options: readonly FilterOption[]; label: string; icon?: ReactNode; className?: string; fixedWidth?: string; tall?: boolean; /** Colours the button (fill, border, text) in place of the default white glass. */ toneClass?: string; /** Open the list above the button, for a button at the bottom of a panel. */ openUp?: boolean; /** Text on the button in place of the chosen option, for an action menu such as "Update Status". */ buttonLabel?: string; /** Classes for the outer box, for example "w-full" with fixedWidth "w-full" to fill a row. */ rootClassName?: string }) {
  const { open, mounted, hide, toggle } = useMenuPresence();
  const items = options.map((o): { value: string; label: string; disabled?: boolean } => (typeof o === "string" ? { value: o, label: o } : o));
  const current = buttonLabel ?? items.find((o) => o.value === value)?.label ?? value;
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, hide]);

  return (
    <div ref={root} className={cn("relative", rootClassName)} onKeyDown={(e) => e.key === "Escape" && hide()}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={toggle}
        className={cn(toneClass ? cn("border", toneClass) : "glass-pill text-ink", "flex items-center gap-2 rounded-full pl-4 pr-3 text-[15px] font-medium [font-variant-ligatures:none] [font-feature-settings:'calt'_0,'liga'_0,'clig'_0]", tall ? "h-[52px]" : "h-11", fixedWidth, className)}
      >
        {icon}
        <span className={cn("whitespace-nowrap", fixedWidth && "min-w-0 flex-1 truncate text-left")} title={current}>{current}</span>
        <span className={cn("h-6 w-px shrink-0", toneClass ? "bg-current opacity-25" : "bg-[#CDEFDB]")} aria-hidden="true" />
        <ChevronDown size={16} className={cn("shrink-0 transition-transform", !toneClass && "text-ink", open && "rotate-180")} aria-hidden="true" />
      </button>
      {mounted && (
        <ul
          data-state={open ? "open" : "closed"}
          id={listId}
          role="listbox"
          aria-label={label}
          className={cn("[font-variant-ligatures:none] [font-feature-settings:'calt'_0,'liga'_0,'clig'_0] menu-pop scrollbar-thin absolute right-0 z-50 max-h-[320px] overflow-y-auto rounded-2xl border border-white/10 bg-[#121614] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]", openUp ? "menu-pop-up bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]", fixedWidth ?? "min-w-full max-w-[calc(100vw-48px)]")}
        >
          {items.map((o, idx) => {
            const selected = o.value === value;
            return (
              <li
                key={o.value}
                style={{ "--i": idx } as CSSProperties}
                role="option"
                aria-selected={selected}
                aria-disabled={o.disabled || undefined}
                tabIndex={o.disabled ? -1 : 0}
                onClick={() => {
                  if (o.disabled) return;
                  onChange(o.value);
                  hide();
                }}
                onKeyDown={(e) => {
                  if (o.disabled) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onChange(o.value);
                    hide();
                  }
                }}
                className={cn(
                  "menu-item flex items-center justify-between gap-4 rounded-xl px-3.5 py-2.5 text-[16px] font-medium outline-none transition-colors",
                  o.disabled
                    ? "cursor-not-allowed text-white/30"
                    : cn("cursor-pointer", selected ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white focus-visible:bg-white/10"),
                )}
              >
                <span className={fixedWidth ? "min-w-0 truncate" : "whitespace-nowrap"}>{o.label}</span>
                {selected && <Check size={15} className="text-[#4ADE80]" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
