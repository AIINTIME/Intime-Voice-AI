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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={centerInContent ? { paddingLeft: contentLeft + 24 } : undefined}>
      <div
        className="absolute inset-0 bg-black/45 dark:bg-black/70"
        onClick={onClose}
      />
      <div
        className={cn(
          "relative flex max-h-[85vh] w-full flex-col rounded-[22px] border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95",
          width
        )}
      >
        <div className="flex shrink-0 items-start justify-between border-b border-ink/10 px-6 py-4 dark:border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-ink dark:text-ink-dark">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                {subtitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
            aria-label={t("ui.modal.close", "Close")}
          >
            <X size={18} />
          </button>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-ink/10 px-6 py-4 dark:border-white/10">
            {footer}
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
