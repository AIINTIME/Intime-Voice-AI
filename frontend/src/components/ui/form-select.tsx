"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Portal } from "@/components/ui/portal";

export interface FormSelectOption {
  value: string;
  label: string;
}

const PANEL_GAP = 6;
const PANEL_MAX_H = 288;
const EXIT_MS = 150;

interface PanelPos {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/**
 * Open/close state for a dropdown panel that is drawn in a portal under (or, when there's no
 * room, above) its trigger: it measures the trigger, flips when needed, keeps the panel mounted
 * through the exit animation, and closes when the page scrolls or resizes underneath it.
 */
export function useDropdownPanel(triggerRef: RefObject<HTMLElement | null>, estimatedHeight: number) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false); // in the DOM (stays through the exit animation)
  const [shown, setShown] = useState(false); // drives the enter/exit transition
  const [pos, setPos] = useState<PanelPos>({ left: 0, width: 0, maxHeight: PANEL_MAX_H });
  const [flipped, setFlipped] = useState(false);

  const open = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - PANEL_GAP - 12;
    const above = r.top - PANEL_GAP - 12;
    const up = below < Math.min(PANEL_MAX_H, estimatedHeight) && above > below;
    setFlipped(up);
    setPos(
      up
        ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + PANEL_GAP, maxHeight: Math.min(PANEL_MAX_H, above) }
        : { left: r.left, width: r.width, top: r.bottom + PANEL_GAP, maxHeight: Math.min(PANEL_MAX_H, below) }
    );
    setMounted(true);
  }, [triggerRef, estimatedHeight]);

  const close = useCallback(() => setShown(false), []);

  // Enter: paint the closed state first, then flip to the open state so the transition runs.
  useLayoutEffect(() => {
    if (!mounted) return;
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, [mounted]);

  // Exit: unmount once the fade-out has played.
  useEffect(() => {
    if (shown || !mounted) return;
    const id = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(id);
  }, [shown, mounted]);

  // The panel is positioned from the trigger's rect, so it must close when the page moves under it.
  useEffect(() => {
    if (!mounted) return;
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      close();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [mounted, close]);

  return { panelRef, mounted, shown, pos, flipped, open, close };
}

/** The floating panel: backdrop that closes on outside click, plus the animated surface. */
export function DropdownPanel({
  panel,
  className,
  children,
}: {
  panel: Pick<ReturnType<typeof useDropdownPanel>, "panelRef" | "shown" | "pos" | "flipped" | "close">;
  className?: string;
  children: React.ReactNode;
}) {
  const { panelRef, shown, pos, flipped, close } = panel;
  return (
    <Portal>
      <div className="fixed inset-0 z-[60]" onMouseDown={close} />
      <div
        ref={panelRef}
        style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
        className={cn(
          "fixed z-[61] rounded-[14px] border border-white bg-white/95 shadow-glass-lg backdrop-blur-2xl",
          "transition-[opacity,transform] duration-150 ease-out dark:border-white/10 dark:bg-[#0D111C]/95",
          flipped ? "origin-bottom" : "origin-top",
          shown ? "translate-y-0 scale-100 opacity-100" : cn("pointer-events-none scale-[0.97] opacity-0", flipped ? "translate-y-1" : "-translate-y-1"),
          className
        )}
      >
        {children}
      </div>
    </Portal>
  );
}

/**
 * Form-field dropdown that replaces the native <select>: the list animates open/closed, is
 * rendered in a portal (so a dialog's scroll area never clips it) and flips above the field
 * when there's no room below.
 */
export function FormSelect({
  value,
  onChange,
  options,
  ariaLabel,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: FormSelectOption[];
  ariaLabel?: string;
  placeholder?: string;
  /** Classes for the trigger button — pass the same field styling the page's inputs use. */
  className?: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panel = useDropdownPanel(triggerRef, options.length * 40 + 12);
  const { mounted, shown, open, close } = panel;
  const [active, setActive] = useState(-1);

  const current = options.find((o) => o.value === value);

  function openList() {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    open();
  }

  useEffect(() => {
    if (shown) panel.panelRef.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView({ block: "nearest" });
  }, [shown, active, panel.panelRef]);

  function choose(v: string) {
    onChange(v);
    close();
    triggerRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!mounted) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // don't also close the dialog this select lives in
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (options[active]) choose(options[active].value);
    } else if (e.key === "Tab") {
      close();
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={shown}
        onClick={() => (mounted ? close() : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          "flex w-full min-w-0 items-center justify-between gap-3 text-left outline-none transition-shadow focus-visible:shadow-[0_0_0_4px_rgba(37,99,235,0.15)]",
          className
        )}
      >
        <span className={cn("truncate", !current && "text-ink-muted dark:text-ink-dark-muted")}>{current?.label ?? placeholder ?? ""}</span>
        <ChevronDown size={16} className={cn("shrink-0 text-ink-muted transition-transform duration-200 dark:text-ink-dark-muted", shown && "rotate-180")} />
      </button>

      {mounted && (
        <DropdownPanel panel={panel} className="scrollbar-thin overflow-y-auto p-1.5">
          <div role="listbox">
            {options.map((o, i) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                data-active={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.value)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-[9px] px-3 py-2 text-left text-sm transition-colors",
                  o.value === value ? "font-semibold text-accent-violet-600 dark:text-accent-violet-300" : "text-ink dark:text-ink-dark",
                  i === active ? "bg-accent-violet-500/10 dark:bg-white/10" : ""
                )}
              >
                <span className="truncate">{o.label}</span>
                {o.value === value && <Check size={14} className="shrink-0" />}
              </button>
            ))}
          </div>
        </DropdownPanel>
      )}
    </>
  );
}
