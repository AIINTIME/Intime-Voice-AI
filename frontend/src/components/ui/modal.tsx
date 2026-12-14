"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { Portal } from "@/components/ui/portal";

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  width = "max-w-2xl",
  footer,
  headerActions,
  tintedHeader = false,
  roundClose = false,
  popup = false,
  fillShell = false,
  centerInContent = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  footer?: React.ReactNode;
  /** Buttons shown in the header, to the left of the close button (e.g. Cancel / Save). */
  headerActions?: React.ReactNode;
  /** Give the header a slightly different shade from the body. */
  tintedHeader?: boolean;
  /** The red round close button (with its hover turn) on a header that keeps the plain colour. A tinted header always has it. */
  roundClose?: boolean;
  /** A floating card on every screen size: centred top to bottom with a margin on all sides (phones included, instead of a sheet on the
   *  bottom edge), and it pops in when it opens: the backdrop fades and the card scales up with a soft bounce. */
  popup?: boolean;
  /** Make the dialog exactly the size and position of the page card (the glass shell right of the sidebar), on phones as well. */
  fillShell?: boolean;
  /** Centre the dialog in the page area right of the sidebar instead of the whole viewport. */
  centerInContent?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  // keep the last title while the exit animation plays (callers often clear it when closing)
  const shownTitle = useRef(title);
  if (open) shownTitle.current = title;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Left edge of <main>, so the dialog centres in the content area; tracks the sidebar collapsing.
  const [contentLeft, setContentLeft] = useState(0);
  useEffect(() => {
    if (!open || !centerInContent) return;
    const main = document.querySelector("main");
    if (!main) return;
    const measure = () => setContentLeft(main.getBoundingClientRect().left);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, centerInContent]);

  // Edges and corner radius of the page card (.glass-shell), so the dialog covers it exactly on every screen size.
  const [area, setArea] = useState<{ top: number; left: number; right: number; bottom: number; radius: string; inset: number } | null>(null);
  useEffect(() => {
    if (!open || !fillShell) return;
    const shell = document.querySelector("main .glass-shell");
    if (!shell) return;
    const measure = () => {
      const r = shell.getBoundingClientRect();
      // phones: the card sits a little inside the page card at the top and bottom, so it is shorter than the page card
      const inset = window.innerWidth < 640 ? 36 : 0;
      setArea({ top: r.top + inset, left: r.left, right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom + inset, radius: getComputedStyle(shell).borderRadius || "30px", inset });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(shell);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, fillShell]);

  // Smooth open / close for fillShell dialogs: the card eases in (fade, slight rise and scale) and the backdrop fades; on close the
  // dialog stays mounted until the exit finishes. Other dialogs mount and unmount instantly, as before.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!fillShell) return;
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const id = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(id);
  }, [open, fillShell]);

  if (fillShell ? !mounted && !open : !open) return null;

  const frameStyle = fillShell && area ? { paddingTop: area.top, paddingLeft: area.left, paddingRight: area.right, paddingBottom: area.bottom } : centerInContent && contentLeft > 80 ? { paddingLeft: contentLeft + 24 } : undefined;
  const sizeStyle = fillShell && area ? { maxWidth: "none", borderRadius: area.radius, height: `calc(100dvh - ${area.top + area.bottom}px)`, maxHeight: "none" } : undefined;
  const cardStyle = fillShell
    ? {
        ...sizeStyle,
        opacity: shown ? 1 : 0,
        transform: shown ? "none" : "translateY(28px) scale(0.985)",
        transition: "opacity 320ms cubic-bezier(.22,1,.36,1), transform 380ms cubic-bezier(.22,1,.36,1)",
      }
    : undefined;
  const scrimStyle = fillShell ? { opacity: shown ? 1 : 0, transition: "opacity 320ms ease" } : undefined;

  return (
    <Portal>
    <div className={cn("fixed inset-0 z-50 flex justify-center", popup ? "items-center p-4 sm:p-6" : "items-end p-0 sm:items-center sm:p-6")} style={frameStyle}>
      <div
        className={cn("absolute inset-0 bg-black/45", popup && "sheet-backdrop")}
        style={scrimStyle}
        onClick={onClose}
      />
      <div
        className={cn(
          "relative flex w-full flex-col motion-reduce:!transition-none border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl",
          popup
            ? "popup-panel max-h-[85dvh] rounded-[22px]"
            : "max-h-[92dvh] rounded-b-none rounded-t-[22px] sm:max-h-[85vh] sm:rounded-[22px]",
          width
        )}
        style={cardStyle}
      >
        <div className={cn("shrink-0 border-b px-4 py-3.5 sm:px-6 sm:py-4", tintedHeader ? "border-[#b9d7c6]" : "border-ink/10", tintedHeader ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-t-[inherit] bg-[linear-gradient(180deg,#dcece2,#cfe4d8)]" : "flex items-start justify-between gap-3")}>
          <div className={cn("min-w-0", tintedHeader && "contents")}>
            <h2 className={cn("font-display text-lg font-bold tracking-tight text-ink", tintedHeader && "col-start-1 row-start-1")}>
              {open ? title : shownTitle.current}
            </h2>
            {subtitle && (
              <p className={cn("text-xs text-ink-muted", tintedHeader && "col-span-2 row-start-2")}>
                {subtitle}
              </p>
            )}
          </div>
          <div className={cn("flex shrink-0 items-center gap-2 sm:gap-3", tintedHeader && "col-start-2 row-start-1")}>
            {headerActions}
            <button
              onClick={onClose}
              className={cn(
                tintedHeader || roundClose
                  ? "group flex aspect-square h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#e5322d] bg-[#e5322d]/5 p-0 text-[#e5322d] transition-colors hover:bg-[#e5322d]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5322d]"
                  : "rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
              )}
              aria-label={t("ui.modal.close", "Close")}
            >
              <X size={18} className={cn((tintedHeader || roundClose) && "transition-transform duration-300 ease-out group-hover:rotate-90 motion-reduce:transition-none")} />
            </button>
          </div>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-ink/10 px-4 py-3 sm:gap-3 sm:px-6 sm:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
