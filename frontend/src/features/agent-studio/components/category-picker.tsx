"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Pencil, Tag, X } from "lucide-react";
import { agentCategories, tintStyles } from "@mock/agent-studio/categories";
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
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  const current = agentCategories.find((c) => c.label.toLowerCase() === value?.toLowerCase()) ?? null;
  // A saved value that is not in the preset list is a user-typed "Other" category.
  const custom = !current && value && value.trim() ? value.trim() : null;

  const saveOther = () => {
    const text = otherText.trim();
    if (!text) return;
    onChange(text);
    setOtherOpen(false);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) {
      setOtherOpen(false);
      return;
    }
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
            : "glass-pill !border-white/80 text-[#345746] hover:bg-white dark:text-ink-dark-muted"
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
        <span className="max-w-[180px] truncate">{current ? current.label : (custom ?? "Select category")}</span>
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
              aria-selected={!current && !custom}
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
              {!current && !custom && <Check size={14} className="ml-auto text-accent-violet-500" />}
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
          <li role="none" className="mt-1 border-t border-ink/10 pt-1 dark:border-white/10">
            <button
              type="button"
              role="option"
              aria-selected={!!custom}
              aria-expanded={otherOpen}
              onClick={() => {
                setOtherText(custom ?? "");
                setOtherOpen((o) => !o);
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-accent-violet-500/10 dark:hover:bg-white/10",
                (custom || otherOpen) && "bg-accent-violet-500/10 dark:bg-white/10"
              )}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-violet-500/10 text-accent-violet-500">
                <Pencil size={15} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="text-[13px] font-semibold text-ink dark:text-ink-dark">Other</span>
                <span className="truncate text-[11.5px] text-ink-muted dark:text-ink-dark-muted">
                  {custom ?? "Type your own category"}
                </span>
              </span>
              {custom && !otherOpen && <Check size={14} className="shrink-0 text-accent-violet-500" />}
            </button>
            {otherOpen && (
              <div className="flex items-center gap-1.5 px-2 pb-1.5 pt-1.5">
                <input
                  autoFocus
                  value={otherText}
                  maxLength={60}
                  onChange={(e) => setOtherText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveOther();
                    }
                  }}
                  placeholder="e.g. Travel Concierge"
                  aria-label="Custom category name"
                  className="h-9 min-w-0 flex-1 rounded-[10px] border border-ink/15 bg-white/80 px-2.5 text-[13px] text-ink outline-none focus:border-accent-violet-500 dark:border-white/15 dark:bg-white/5 dark:text-ink-dark"
                />
                <button
                  type="button"
                  onClick={saveOther}
                  disabled={!otherText.trim()}
                  className="h-9 rounded-[10px] bg-accent-violet-500 px-3 text-[13px] font-semibold text-white transition-opacity disabled:opacity-40"
                >
                  Save
                </button>
              </div>
            )}
          </li>
        </ul>
      )}
    </div>
  );
}

/** Read-only coloured badge for an agent's category. */
export function CategoryBadge({ label, className }: { label: string; className?: string }) {
  const c = agentCategories.find((x) => x.label.toLowerCase() === label.toLowerCase());
  if (!label.trim()) return null;
  if (!c) {
    // User-typed "Other" category: neutral badge.
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-accent-violet-500/25 bg-accent-violet-500/10 py-0.5 pl-1 pr-2.5 text-[11.5px] font-semibold text-accent-violet-500",
          className
        )}
      >
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-accent-violet-500/15">
          <Tag size={11} />
        </span>
        <span className="max-w-[160px] truncate">{label}</span>
      </span>
    );
  }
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
