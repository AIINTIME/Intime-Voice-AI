"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export const headerButtonCls =
  "flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-white bg-white/70 px-3.5 text-[13px] font-semibold text-ink shadow-[0_4px_12px_rgba(37,99,235,0.07)] transition-all duration-200 ease-soft hover:-translate-y-px hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark dark:shadow-none dark:hover:bg-white/10";

export const headerPrimaryButtonCls =
  "flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-white/35 bg-gradient-accent px-4 text-[13px] font-semibold text-white shadow-[0_10px_22px_rgba(37,99,235,0.34),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-200 ease-soft [text-shadow:0_1px_1px_rgba(16,38,74,0.25)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98]";

const panelCls =
  "absolute z-30 rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95";

/** A button that opens a small glass panel; click outside or Escape closes it. */
export function PopoverMenu({
  trigger,
  align = "left",
  panelClassName,
  children,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => React.ReactNode;
  align?: "left" | "right";
  panelClassName?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className={cn(panelCls, "top-full mt-1.5", align === "right" ? "right-0" : "left-0", panelClassName)}>
            {children(() => setOpen(false))}
          </div>
        </>
      )}
    </div>
  );
}

export function MenuItem({ onClick, children, active }: { onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors",
        active
          ? "bg-accent-violet-500/10 font-semibold text-accent-violet-600 dark:bg-white/10 dark:text-accent-violet-300"
          : "text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600 dark:text-ink-dark dark:hover:bg-white/10"
      )}
    >
      {children}
    </button>
  );
}

/** Multi-select filter in the glass dropdown style. With `icon` and no label it renders as a square icon button. */
export function GlassMultiSelect({
  label,
  allLabel,
  icon: Icon,
  iconOnly,
  selected,
  options,
  onToggle,
  onClear,
  className,
}: {
  label: string;
  /** Trigger text while nothing is selected. */
  allLabel?: string;
  icon?: React.ElementType;
  iconOnly?: boolean;
  selected: string[];
  options: string[];
  onToggle: (v: string) => void;
  onClear: () => void;
  className?: string;
}) {
  const t = useT();
  const summary = selected.length === 0 ? (allLabel ?? label) : selected.length === 1 ? selected[0] : `${selected.length} ${label.toLowerCase()}`;

  return (
    <div className={className}>
      <PopoverMenu panelClassName="scrollbar-thin max-h-72 min-w-[220px] overflow-y-auto" align={iconOnly ? "right" : "left"} trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          onClick={toggle}
          className={cn(
            "glass-pill relative flex h-11 items-center gap-2.5 rounded-[14px] text-[13.5px] font-medium text-ink dark:text-ink-dark",
            iconOnly ? "w-11 justify-center text-accent-violet-600 dark:text-accent-violet-300" : "w-full px-3.5",
            selected.length > 0 && "border-accent-violet-500"
          )}
        >
          {Icon && <Icon size={16} className={iconOnly ? undefined : "text-accent-violet-600 dark:text-accent-violet-300"} />}
          {!iconOnly && (
            <>
              <span className="min-w-0 flex-1 truncate text-left">{summary}</span>
              <ChevronDown size={16} className={cn("shrink-0 text-ink-muted transition-transform duration-200 dark:text-ink-dark-muted", open && "rotate-180")} />
            </>
          )}
          {iconOnly && selected.length > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent-blue-500" />}
        </button>
      )}>
        {() => (
          <>
            <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted dark:text-ink-dark-muted">{label}</span>
              {selected.length > 0 && (
                <button type="button" onClick={onClear} className="text-[11.5px] font-semibold text-accent-violet-600 hover:underline dark:text-accent-violet-300">
                  {t("calls.formControls.clear", "Clear")}
                </button>
              )}
            </div>
            {options.length === 0 && <p className="px-2.5 py-3 text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("calls.page.noOptions", "Nothing to filter by yet.")}</p>}
            {options.map((opt) => {
              const on = selected.includes(opt);
              return (
                <MenuItem key={opt} onClick={() => onToggle(opt)} active={on}>
                  <span className="truncate">{opt}</span>
                  {on && <Check size={14} className="shrink-0" />}
                </MenuItem>
              );
            })}
          </>
        )}
      </PopoverMenu>
    </div>
  );
}

/** Tiny bar sparkline; `values` are scaled against their own maximum. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const max = Math.max(...values, 0);
  return (
    <div className={cn("flex h-10 items-end gap-[3px]", className)} aria-hidden="true">
      {values.map((v, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-current opacity-60"
          style={{ height: `${max > 0 ? Math.max(12, Math.round((v / max) * 100)) : 12}%` }}
        />
      ))}
    </div>
  );
}

export function StatCard({
  icon: Icon,
  value,
  label,
  series,
  tone,
}: {
  icon: React.ElementType;
  value: string;
  label: string;
  /** Omit when there's no history to chart. */
  series?: number[];
  tone: "blue" | "green" | "red" | "violet" | "amber" | "slate";
}) {
  const tones = {
    blue: { tile: "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300", bars: "text-accent-blue-500" },
    green: { tile: "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success", bars: "text-status-success" },
    red: { tile: "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]", bars: "text-[#ef4444]" },
    violet: { tile: "bg-accent-violet-500/10 text-accent-violet-600 dark:text-accent-violet-300", bars: "text-accent-violet-500" },
    amber: { tile: "bg-[#f59e0b]/[0.14] text-[#d97706] dark:text-[#fcd34d]", bars: "text-[#f59e0b]" },
    slate: { tile: "bg-ink/[0.07] text-[#4b5d7c] dark:bg-white/10 dark:text-ink-dark-muted", bars: "text-[#64748b]" },
  }[tone];

  return (
    <div className="glass-card flex items-center gap-4 p-4">
      <span className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl", tones.tile)}>
        <Icon size={26} />
      </span>
      <div className="min-w-0">
        <p className="font-display text-[28px] font-bold leading-none tracking-[-0.02em] text-ink dark:text-ink-dark">{value}</p>
        <p className="mt-1.5 text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{label}</p>
      </div>
      {series && <Sparkline values={series} className={cn("ml-auto w-[88px] shrink-0 justify-end", tones.bars)} />}
    </div>
  );
}
