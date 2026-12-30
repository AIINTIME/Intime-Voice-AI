"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Portal } from "@/components/ui/portal";

export interface FormSelectOption {
  value: string;
  label: string;
  /** Shown greyed out and not selectable (for example a "Not set" header above the real choices). */
  disabled?: boolean;
  /** Small picture shown before the label in the open list (a provider logo, for example). */
  icon?: React.ReactNode;
}

/** "graphite" is the dark grey system-menu look: the list is a dark panel with light text and a blue selected row. */
export type DropdownTone = "default" | "graphite";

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
export function useDropdownPanel(triggerRef: RefObject<HTMLElement | null>, estimatedHeight: number, maxPanelHeight: number = PANEL_MAX_H) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false); // in the DOM (stays through the exit animation)
  const [shown, setShown] = useState(false); // drives the enter/exit transition
  const [pos, setPos] = useState<PanelPos>({ left: 0, width: 0, maxHeight: maxPanelHeight });
  const [flipped, setFlipped] = useState(false);

  const open = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - PANEL_GAP - 12;
    const above = r.top - PANEL_GAP - 12;
    const up = below < Math.min(maxPanelHeight, estimatedHeight) && above > below;
    setFlipped(up);
    setPos(
      up
        ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + PANEL_GAP, maxHeight: Math.min(maxPanelHeight, above) }
        : { left: r.left, width: r.width, top: r.bottom + PANEL_GAP, maxHeight: Math.min(maxPanelHeight, below) }
    );
    setMounted(true);
  }, [triggerRef, estimatedHeight, maxPanelHeight]);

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
  tone = "default",
  children,
}: {
  panel: Pick<ReturnType<typeof useDropdownPanel>, "panelRef" | "shown" | "pos" | "flipped" | "close">;
  className?: string;
  tone?: DropdownTone;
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
          "fixed z-[61] shadow-glass-lg backdrop-blur-2xl",
          tone === "graphite"
            ? "rounded-[12px] border border-white/30 bg-[#5b5d5f]/[0.97] text-white"
            : "rounded-[14px] border border-white bg-white/95",
          "transition-[opacity,transform] duration-150 ease-out",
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
  id,
  value,
  onChange,
  options,
  ariaLabel,
  placeholder,
  className,
  tone = "default",
  maxPanelHeight = PANEL_MAX_H,
  leading,
  disabled = false,
}: {
  /** Set it when a <label htmlFor> points at the field, or a form looks the field up by name. */
  id?: string;
  value: string;
  onChange: (v: string) => void;
  options: FormSelectOption[];
  ariaLabel?: string;
  placeholder?: string;
  /** Classes for the trigger button — pass the same field styling the page's inputs use. */
  className?: string;
  /** Look of the list (the trigger is styled by `className`). */
  tone?: DropdownTone;
  /** Tallest the open list gets, in px. The list is a fixed-size box that scrolls inside itself once the options need more. */
  maxPanelHeight?: number;
  /** Picture shown before the chosen label inside the field itself. */
  leading?: React.ReactNode;
  /** Greyed out and not openable. */
  disabled?: boolean;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panel = useDropdownPanel(triggerRef, options.length * (tone === "graphite" ? 32 : 40) + 12, maxPanelHeight);
  const { mounted, shown, open, close } = panel;
  const [active, setActive] = useState(-1);
  const typed = useRef({ text: "", at: 0 });

  const current = options.find((o) => o.value === value);
  const firstEnabled = options.findIndex((o) => !o.disabled);
  /** Next selectable option from `from` in direction `dir` (stays put at either end). */
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i].disabled) return i;
    return from;
  };

  function openList() {
    const at = options.findIndex((o) => o.value === value && !o.disabled);
    setActive(at >= 0 ? at : Math.max(0, firstEnabled));
    open();
  }

  /** Type a few letters to jump to an option that starts with them, as a native select does. */
  function jumpTo(key: string) {
    const now = Date.now();
    typed.current = { text: now - typed.current.at > 700 ? key.toLowerCase() : typed.current.text + key.toLowerCase(), at: now };
    const text = typed.current.text;
    const from = text.length === 1 ? active + 1 : 0; // a repeated single letter cycles through the matches
    const order = [...options.keys()];
    const hit = [...order.slice(from), ...order.slice(0, from)].find((i) => !options[i].disabled && options[i].label.toLowerCase().startsWith(text));
    if (hit === undefined) return;
    if (!mounted) openList();
    setActive(hit);
  }

  useEffect(() => {
    if (shown) panel.panelRef.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView({ block: "nearest" });
  }, [shown, active, panel.panelRef]);

  function choose(v: string) {
    typed.current = { text: "", at: 0 };
    onChange(v);
    close();
    triggerRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!mounted) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openList();
      } else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        jumpTo(e.key);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // don't also close the dialog this select lives in
      typed.current = { text: "", at: 0 };
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => step(i, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => step(i, -1));
    } else if (e.key === "Enter" || (e.key === " " && Date.now() - typed.current.at > 700)) {
      e.preventDefault();
      if (options[active] && !options[active].disabled) choose(options[active].value);
    } else if (e.key === "Tab") {
      close();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      jumpTo(e.key);
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={shown}
        disabled={disabled}
        onClick={() => (mounted ? close() : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          "flex w-full min-w-0 items-center justify-between gap-3 text-left outline-none transition-shadow focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.15)] disabled:cursor-not-allowed disabled:opacity-40",
          className
        )}
      >
        {leading}
        <span className={cn("min-w-0 flex-1 truncate", !current && "text-ink-muted")}>{current?.label ?? placeholder ?? ""}</span>
        <ChevronDown size={16} className={cn("shrink-0 text-ink-muted transition-transform duration-200", shown && "rotate-180")} />
      </button>

      {mounted && (
        <DropdownPanel panel={panel} tone={tone} className={cn("overflow-y-auto p-1.5", tone === "graphite" ? "scrollbar-graphite" : "scrollbar-thin")}>
          <div role="listbox" aria-label={ariaLabel}>
            {options.map((o, i) => {
              const selected = o.value === value && !o.disabled;
              return tone === "graphite" ? (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active}
                  onMouseMove={() => !o.disabled && i !== active && setActive(i)} // real pointer movement only: a list that opens under a parked pointer must not override the keyboard
                  onMouseDown={(e) => e.preventDefault()} // keep keyboard focus on the field, so Escape and the arrow keys keep working
                  onClick={() => !o.disabled && choose(o.value)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left text-[14px] leading-5 transition-colors",
                    o.disabled ? "cursor-default text-white/40" : selected ? "bg-[#3e9a6f] text-white" : i === active ? "bg-white/10 text-white" : "text-white/90"
                  )}
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selected && <Check size={14} strokeWidth={2.6} />}</span>
                  {o.icon}
                  <span className="truncate">{o.label}</span>
                </button>
              ) : (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active}
                  onMouseMove={() => !o.disabled && i !== active && setActive(i)} // real pointer movement only: a list that opens under a parked pointer must not override the keyboard
                  onMouseDown={(e) => e.preventDefault()} // keep keyboard focus on the field, so Escape and the arrow keys keep working
                  onClick={() => !o.disabled && choose(o.value)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-[9px] px-3 py-2 text-left text-sm transition-colors",
                    o.disabled ? "cursor-default text-ink-muted/60" : o.value === value ? "font-semibold text-accent-violet-600" : "text-ink",
                    i === active && !o.disabled ? "bg-accent-violet-500/10" : ""
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {o.value === value && <Check size={14} className="shrink-0" />}
                </button>
              );
            })}
          </div>
        </DropdownPanel>
      )}
    </>
  );
}
