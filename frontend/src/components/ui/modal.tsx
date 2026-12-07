"use client";

import { useEffect, useState } from "react";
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
  centerInContent = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  footer?: React.ReactNode;
  /** Centre the dialog in the page area right of the sidebar instead of the whole viewport. */
  centerInContent?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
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

  if (!open) return null;

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" style={centerInContent && contentLeft > 80 ? { paddingLeft: contentLeft + 24 } : undefined}>
      <div
        className="absolute inset-0 bg-black/45"
        onClick={onClose}
      />
      <div
        className={cn(
          "relative flex max-h-[92dvh] w-full flex-col rounded-b-none rounded-t-[22px] border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl sm:max-h-[85vh] sm:rounded-[22px]",
          width
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-ink/10 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-ink-muted">
                {subtitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
            aria-label={t("ui.modal.close", "Close")}
          >
            <X size={18} />
          </button>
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
