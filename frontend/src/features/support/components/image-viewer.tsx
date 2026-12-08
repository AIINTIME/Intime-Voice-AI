"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import { Portal } from "@/components/ui/portal";

/** A full-size view of an attached image over the page. Escape, the cross or a click outside the image closes it.
 *  It sits above the side panel, so the ticket stays open underneath. */
export function ImageViewer({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const t = useT();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The side panel also listens for Escape; close only the image first.
      e.stopImmediatePropagation();
      onClose();
    };
    // Capture phase, so this runs before the panel's own Escape handler.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <Portal>
      <div role="dialog" aria-modal="true" aria-label={name} className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 p-3 sm:p-6">
        <div className="absolute inset-0 bg-black/80" onClick={onClose} />
        <div className="relative z-10 flex w-full max-w-[1100px] items-center justify-between gap-3 text-white">
          <p className="min-w-0 truncate text-[15px] font-semibold">{name}</p>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label={t("ui.drawer.close", "Close")}
            className="group glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-transparent text-ink transition-[border-color,box-shadow,opacity] duration-200 hover:border-red-500 hover:text-red-600 focus-visible:border-red-500"
          >
            <X size={18} strokeWidth={2.4} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:rotate-90 group-focus-visible:rotate-90 motion-reduce:transition-none" />
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link or blob from storage, so not a next/image source */}
        <img src={src} alt={name} className="relative z-10 max-h-[calc(100vh-140px)] max-sm:max-h-[calc(100dvh-110px)] w-auto max-w-full rounded-2xl bg-white object-contain shadow-[0_24px_60px_rgba(0,0,0,0.5)]" />
      </div>
    </Portal>
  );
}
