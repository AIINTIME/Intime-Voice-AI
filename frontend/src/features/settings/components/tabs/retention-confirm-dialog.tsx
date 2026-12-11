"use client";

import { useEffect, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { useT } from "@/lib/i18n/language-provider";
import type { RetentionConfirm } from "@/features/settings/api/retention";

const WORD = "DELETE";

/**
 * The warning shown when a retention box is unchecked and the platform is still holding purged items. It names the action, counts what
 * will be deleted, says plainly that it cannot be undone, and asks the person to type DELETE before the red button works. Cancel is
 * the default focus. A failed delete shows here and nothing was deleted. Escape, the backdrop and Cancel close it (not while deleting).
 */
export function RetentionConfirmDialog({
  counts,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  counts: RetentionConfirm;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const [typed, setTyped] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (!busy) onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel]);

  const total = counts.toolsToDelete + counts.kbToDelete;
  const ready = typed.trim() === WORD && !busy;

  return (
    <Portal>
      <div role="alertdialog" aria-modal="true" aria-labelledby="retention-confirm-title" aria-describedby="retention-confirm-body" className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6">
        <div className="absolute inset-0 bg-black/55" onClick={() => !busy && onCancel()} />
        <div data-state="open" className="menu-pop relative z-10 max-h-[92vh] w-full max-w-[460px] overflow-y-auto rounded-[28px] bg-white px-5 pb-6 pt-8 shadow-[0_24px_60px_rgba(0,0,0,0.35)] sm:px-7">
          <div className="relative mx-auto mb-4 flex h-[88px] w-[88px] items-center justify-center rounded-full bg-[#FDECEA]" aria-hidden="true">
            <span className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[#FAD4D0] text-[#B42318]">
              <Trash2 size={28} strokeWidth={1.9} />
            </span>
            <span className="absolute -right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#E5484D] text-white ring-4 ring-white">
              <TriangleAlert size={13} strokeWidth={2.4} />
            </span>
          </div>
          <h2 id="retention-confirm-title" className="text-center font-display text-[20px] font-bold tracking-tight text-ink">
            {t("settings.retention.confirmTitle", "Delete everything held for the Super Admin?")}
          </h2>

          <div id="retention-confirm-body">
            <p className="mt-3 text-center text-[13.5px] text-ink-muted">{t("settings.retention.confirmIntro", "These will be deleted for good:")}</p>
            <ul className="mx-auto mt-2 max-w-[320px] space-y-1.5">
              {counts.toolsToDelete > 0 && (
                <li className="rounded-xl bg-[#F4F8F6] px-3 py-2 text-[13.5px] font-semibold text-ink">
                  {counts.toolsToDelete} {t("settings.retention.confirmTools", "deleted tool(s)")}
                </li>
              )}
              {counts.kbToDelete > 0 && (
                <li className="rounded-xl bg-[#F4F8F6] px-3 py-2 text-[13.5px] font-semibold text-ink">
                  {counts.kbToDelete} {t("settings.retention.confirmKb", "deleted knowledge base(s), with their documents, search data and files")}
                </li>
              )}
            </ul>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-ink-muted">
              <li>{t("settings.retention.confirmPointUndo", "The Super Admin can no longer restore them. This cannot be undone.")}</li>
              <li>{t("settings.retention.confirmPointOwn", "Items still in your own recycle bin are not touched. You can still restore those.")}</li>
              <li>{t("settings.retention.confirmPointFinal", "From now on, deleting from the recycle bin is final.")}</li>
            </ul>
          </div>

          <label htmlFor="retention-confirm-type" className="mt-4 block text-[12.5px] font-semibold text-ink">
            {t("settings.retention.confirmType", "Type")} <span className="rounded bg-[#FDECEA] px-1.5 py-0.5 font-mono text-[#B42318]">{WORD}</span> {t("settings.retention.confirmTypeTo", "to confirm")}
          </label>
          <input
            id="retention-confirm-type"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            disabled={busy}
            onChange={(e) => setTyped(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 font-mono text-[13.5px] text-ink outline-none transition focus:border-[#D92D20] focus:ring-4 focus:ring-[#D92D20]/15"
          />

          {error && (
            <p role="alert" className="mt-3 rounded-xl border border-[#F3C6C2] bg-[#FDECEA] px-3 py-2 text-[12.5px] font-semibold text-[#B42318]">
              {error}
            </p>
          )}

          <div className="mt-5 flex gap-3">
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
              disabled={!ready}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#D92D20] text-[13.5px] font-semibold text-white shadow-[0_8px_18px_rgba(217,45,32,0.28)] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              <Trash2 size={15} aria-hidden="true" />
              {busy
                ? t("settings.retention.deleting", "Deleting…")
                : `${t("settings.retention.confirmButton", "Delete")} ${total} ${total === 1 ? t("settings.retention.item", "item") : t("settings.retention.items", "items")} ${t("settings.retention.andSave", "and save")}`}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
