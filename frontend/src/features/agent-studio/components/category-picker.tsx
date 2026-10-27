"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Tag, X } from "lucide-react";
import { agentCategories, tintStyles } from "@/features/agent-studio/data/categories";
import { cn } from "@/lib/utils";

/** Colour-coded category dropdown. Choosing "No category" clears it. */
export function CategorySelect({
  value,
  onChange,
  className,
}: {
  value: string | null;
  onChange: (label: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = agentCategories.find((c) => c.label.toLowerCase() === value?.toLowerCase()) ?? null;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const CurrentIcon = current?.icon;

  return (
    <div className={cn("relative", className)} ref={ref}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 items-center gap-2 rounded-[10px] border py-0 pl-1.5 pr-2.5 text-[13px] font-semibold leading-none transition-all duration-200",
          current
            ? tintStyles[current.tint].chip
            : "glass-pill !border-white/80 text-[#34507c] hover:bg-white dark:text-ink-dark-muted"
        )}
      >
        <span
          className={cn(
            "flex h-6 w-6 items-center justify-center rounded-full",
            current ? tintStyles[current.tint].soft : "bg-accent-violet-500/10 text-accent-violet-500"
          )}
        >
          {CurrentIcon ? <CurrentIcon size={13} /> : <Tag size={13} />}
        </span>
        {current ? current.label : "Select category"}
        <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label="Agent category"
          className="scrollbar-thin absolute left-0 top-full z-40 mt-1.5 max-h-[320px] w-[300px] overflow-y-auto rounded-[14px] border border-white bg-white/95 p-1.5 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95"
        >
          <li role="none">
            <button
              type="button"
              role="option"
              aria-selected={!current}
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left text-[13px] text-ink-muted hover:bg-accent-violet-500/10 dark:text-ink-dark-muted dark:hover:bg-white/10"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-ink/5 dark:bg-white/10">
                <X size={14} />
              </span>
              No category
              {!current && <Check size={14} className="ml-auto text-accent-violet-500" />}
            </button>
          </li>
          {agentCategories.map((c) => {
            const selected = current?.label === c.label;
            const Icon = c.icon;
            return (
              <li key={c.label} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(c.label);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-accent-violet-500/10 dark:hover:bg-white/10",
                    selected && "bg-accent-violet-500/10 dark:bg-white/10"
                  )}
                >
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]", tintStyles[c.tint].soft)}>
                    <Icon size={16} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate text-[13px] font-semibold text-ink dark:text-ink-dark">{c.label}</span>
                    <span className="truncate text-[11.5px] text-ink-muted dark:text-ink-dark-muted">{c.hint}</span>
                  </span>
                  {selected && <Check size={14} className="shrink-0 text-accent-violet-500" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Read-only coloured badge for an agent's category. */
export function CategoryBadge({ label, className }: { label: string; className?: string }) {
  const c = agentCategories.find((x) => x.label.toLowerCase() === label.toLowerCase());
  if (!c) return null;
  const Icon = c.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-[11.5px] font-semibold",
        tintStyles[c.tint].chip,
        className
      )}
    >
      <span className={cn("flex h-[18px] w-[18px] items-center justify-center rounded-full", tintStyles[c.tint].soft)}>
        <Icon size={11} />
      </span>
      {c.label}
    </span>
  );
}
