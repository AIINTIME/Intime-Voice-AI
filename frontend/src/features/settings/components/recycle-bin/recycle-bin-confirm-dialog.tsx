"use client";

import { useEffect, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { useT } from "@/lib/i18n/language-provider";
import { RECYCLE_BIN_KIND_LABEL, type RecycleBinToDelete } from "@/features/settings/api/recycle-bin";

const WORD = "DELETE";

/**
 * The warning shown when one or more Recycle Bin kinds are turned off and each still has items waiting in it. Names
 * every kind that would be purged and how many, says plainly that it cannot be undone, and asks the person to type
 * DELETE before the red button works. Mirrors retention-confirm-dialog.tsx's shape (same wording, same gate), but
 * for an arbitrary set of kinds instead of a fixed two.
 */
export function RecycleBinConfirmDialog({
  toDelete,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  toDelete: RecycleBinToDelete;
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

  const entries = (Object.entries(toDelete) as [keyof typeof RECYCLE_BIN_KIND_LABEL, number][]).filter(([, count]) => count > 0);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  const ready = typed.trim() === WORD && !busy;

  return (
    <Portal>
      <div role="alertdialog" aria-modal="true" aria-labelledby="recycle-bin-confirm-title" aria-describedby="recycle-bin-confirm-body" className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6">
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
          <h2 id="recycle-bin-confirm-title" className="text-center font-display text-[20px] font-bold tracking-tight text-ink">
            {t("settings.recycleBin.confirmTitle", "Empty these Recycle Bins for good?")}
          </h2>

          <div id="recycle-bin-confirm-body">
            <p className="mt-3 text-center text-[13.5px] text-ink-muted">{t("settings.recycleBin.confirmIntro", "These will be deleted for good:")}</p>
            <ul className="mx-auto mt-2 max-w-[320px] space-y-1.5">
              {entries.map(([kind, count]) => (
                <li key={kind} className="rounded-xl bg-[#F4F8F6] px-3 py-2 text-[13.5px] font-semibold text-ink">
                  {count} {RECYCLE_BIN_KIND_LABEL[kind]}
                </li>
              ))}
            </ul>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-ink-muted">
              <li>{t("settings.recycleBin.confirmPointUndo", "This cannot be undone.")}</li>
              <li>{t("settings.recycleBin.confirmPointFinal", "From now on, deleting one of these kinds is final — it never reaches a recycle bin.")}</li>
              <li>{t("settings.recycleBin.confirmPointOn", "Turning a kind back on later only protects what you delete after that point.")}</li>
            </ul>
          </div>

          <label htmlFor="recycle-bin-confirm-type" className="mt-4 block text-[12.5px] font-semibold text-ink">
            {t("settings.recycleBin.confirmType", "Type")} <span className="rounded bg-[#FDECEA] px-1.5 py-0.5 font-mono text-[#B42318]">{WORD}</span> {t("settings.recycleBin.confirmTypeTo", "to confirm")}
          </label>
          <input
            id="recycle-bin-confirm-type"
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
                ? t("settings.recycleBin.deleting", "Deleting…")
                : `${t("settings.recycleBin.confirmButton", "Delete")} ${total} ${total === 1 ? t("settings.recycleBin.item", "item") : t("settings.recycleBin.items", "items")} ${t("settings.recycleBin.andSave", "and save")}`}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
