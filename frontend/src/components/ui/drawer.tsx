"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { usePresence } from "@/lib/use-presence";
import { Portal } from "@/components/ui/portal";

/** How long the closing slide runs. Keep it equal to the `drawer-out` duration in globals.css. */
const DRAWER_CLOSE_MS = 300;

interface DrawerContent {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/** A side panel that slides in from the right while the page behind it dims, and slides back out when it closes. While it slides out it
 *  keeps showing what it showed when it was open, because the page usually clears its data the moment the panel is told to close. */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  width = "w-[520px]",
  headerActions,
  roundClose = false,
  variant = "plain",
  icon,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  /** Rendered in the top-right corner, to the left of the close button — e.g. a Download action. */
  headerActions?: React.ReactNode;
  /** The Super Admin close button: a round glass button with a red ring on hover, and the cross turns a quarter. */
  roundClose?: boolean;
  /** "form" is the card style used by the settings forms: a mint panel, an icon tile in the header, a round close button and a fixed footer. */
  variant?: "plain" | "form";
  /** The icon shown in a tile before the title. Used by the "form" variant only. */
  icon?: React.ReactNode;
  /** A bar of actions fixed at the bottom. Used by the "form" variant only. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  const present = usePresence(open, DRAWER_CLOSE_MS);

  // The last content seen while open, shown again during the closing slide.
  const lastOpen = useRef<DrawerContent>({ title, subtitle, headerActions, footer, children });
  useEffect(() => {
    if (open) lastOpen.current = { title, subtitle, headerActions, footer, children };
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!present) return null;

  // eslint-disable-next-line react-hooks/refs -- while closing, the parent has already cleared its data, so the panel shows the content it had when it was open
  const shown: DrawerContent = open ? { title, subtitle, headerActions, footer, children } : lastOpen.current;
  const state = open ? "open" : "closed";
  const form = variant === "form";

  return (
    <Portal>
    <div className={cn("fixed inset-0 z-40 flex justify-end", !open && "pointer-events-none")}>
      <div
        data-state={state}
        className="drawer-backdrop absolute inset-0 bg-black/45"
        onClick={onClose}
      />
      <div
        data-state={state}
        aria-hidden={!open}
        className={cn(
          "drawer-panel relative flex h-dvh max-h-dvh max-w-full flex-col border-l border-white shadow-glass-lg backdrop-blur-2xl",
          form ? "overflow-hidden rounded-l-xl bg-gradient-to-b from-[#f4fbf7] to-[#e4f3ea]" : "bg-[#f7faff]/95",
          width
        )}
      >
        <div className={cn("flex shrink-0 justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4", form ? "items-center border-b-2 border-[#12a46f] bg-gradient-to-br from-[#d6f1e4] via-[#e4f6ed] to-[#f2faf6]" : "items-start border-b border-ink/10")}>
          <div className="flex min-w-0 items-center gap-3">
            {form && icon && (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#16b67c] to-[#0a8c5f] text-white shadow-[0_6px_14px_rgba(10,140,95,0.35)]">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                {shown.title}
              </h2>
              {shown.subtitle && (
                <p className="truncate text-xs text-ink-muted">
                  {shown.subtitle}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {shown.headerActions}
            {form || roundClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label={t("ui.drawer.close", "Close")}
                className={cn("group glass-pill flex shrink-0 items-center justify-center rounded-full border-2 border-transparent text-ink transition-[border-color,box-shadow,opacity] duration-200 hover:border-red-500 hover:text-red-600 focus-visible:border-red-500", form ? "h-11 w-11" : "h-10 w-10")}
              >
                <X size={18} strokeWidth={2.4} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:rotate-90 group-focus-visible:rotate-90 motion-reduce:transition-none" />
              </button>
            ) : (
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink max-sm:flex max-sm:h-10 max-sm:w-10 max-sm:items-center max-sm:justify-center"
                aria-label={t("ui.drawer.close", "Close")}
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {shown.children}
        </div>
        {form && shown.footer && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#cfe6d8] bg-white/70 px-4 py-3 sm:px-6">
            {shown.footer}
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
