"use client";

import { useEffect } from "react";
import { TriangleAlert, Trash2 } from "lucide-react";
import { AnimatedTrash } from "@/components/ui/animated-trash";
import { Portal } from "@/components/ui/portal";
import { useT } from "@/lib/i18n/language-provider";

/** The "are you sure" popup shown before a ticket is deleted. It sits above the side panel. Escape, the backdrop and Cancel close it
 *  (not while the delete is running); Delete is the only way forward. */
export function DeleteTicketDialog({
  code,
  subject,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  code: string;
  subject: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The side panel also listens for Escape; close only this popup first.
      e.stopImmediatePropagation();
      if (!busy) onCancel();
    };
    // Capture phase, so this runs before the panel's own Escape handler.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel]);

  return (
    <Portal>
      <div role="alertdialog" aria-modal="true" aria-labelledby="delete-ticket-title" aria-describedby="delete-ticket-body" className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6">
        <div className="absolute inset-0 bg-black/55" onClick={() => !busy && onCancel()} />
        <div data-state="open" className="menu-pop relative z-10 w-full max-w-[420px] rounded-[28px] bg-white px-5 pb-6 pt-8 sm:px-7 text-center shadow-[0_24px_60px_rgba(0,0,0,0.35)]">
          {/* A trash can inside two soft red rings, with a small warning mark. */}
          <div className="relative mx-auto mb-5 flex h-[104px] w-[104px] items-center justify-center rounded-full bg-[#FDECEA]" aria-hidden="true">
            <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#FAD4D0] text-[#B42318]">
              <Trash2 size={32} strokeWidth={1.9} />
            </span>
            <span className="absolute -right-0.5 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#E5484D] text-white ring-4 ring-white">
              <TriangleAlert size={15} strokeWidth={2.4} />
            </span>
          </div>
          <h2 id="delete-ticket-title" className="font-display text-[21px] font-bold tracking-tight text-ink">{t("support.tickets.delete.title", "Delete this ticket?")}</h2>
          <p className="mx-auto mt-3 inline-flex max-w-full items-center gap-2 rounded-xl bg-[#F4F8F6] px-3 py-1.5 text-[13px] font-semibold text-ink">
            <span className="shrink-0 rounded-md bg-[#DFF4E8] px-2 py-0.5 text-[12px] font-bold text-[#1B7A47]">#{code}</span>
            <span className="truncate" title={subject}>{subject}</span>
          </p>
          <p id="delete-ticket-body" className="mt-3 text-[13.5px] leading-relaxed text-ink-muted">
            {t("support.tickets.delete.body", "The ticket, its chat and its files will disappear from your list and the support team will stop seeing it. This cannot be undone.")}
          </p>
          {error && <p role="alert" className="mt-4 rounded-xl border border-[#F3C6C2] bg-[#FDECEA] px-3 py-2 text-[12.5px] font-semibold text-[#B42318]">{error}</p>}
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              autoFocus
              onClick={onCancel}
              disabled={busy}
              className="h-11 flex-1 rounded-xl border border-ink/15 bg-white text-[13.5px] font-semibold text-ink transition-colors hover:bg-[#F4F8F6] disabled:opacity-50"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className="group flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#D92D20] text-[13.5px] font-semibold text-white shadow-[0_8px_18px_rgba(217,45,32,0.28)] transition-all hover:brightness-105 disabled:opacity-60"
            >
              <AnimatedTrash size={16} />
              {busy ? t("support.tickets.delete.deleting", "Deleting…") : t("support.tickets.delete.confirm", "Delete ticket")}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
