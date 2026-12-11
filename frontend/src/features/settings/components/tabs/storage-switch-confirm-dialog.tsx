"use client";

import { useEffect, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { useT } from "@/lib/i18n/language-provider";
import type { StorageSwitchConfirm } from "@/features/settings/api/storage";

const WORD = "DELETE";

/**
 * The warning shown when changing where files are stored would remove the organisation's Knowledge Base.
 *  - delete_from_platform (Managed Services to own accounts): our copies of the files and search data are deleted for good.
 *  - clear_records (own accounts to Managed Services): only our records go; the organisation's own accounts are not touched.
 * It counts what goes, says it cannot be undone and asks for DELETE before the red button works. Cancel is the default focus.
 * A failed delete shows here and nothing was switched. Escape, the backdrop and Cancel close it (not while working).
 */
export function StorageSwitchConfirmDialog({
  counts,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  counts: StorageSwitchConfirm;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const wipe = counts.action === "delete_from_platform";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (!busy) onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel]);

  const ready = typed.trim() === WORD && !busy;

  return (
    <Portal>
      <div role="alertdialog" aria-modal="true" aria-labelledby="storage-switch-title" aria-describedby="storage-switch-body" className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6">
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
          <h2 id="storage-switch-title" className="text-center font-display text-[20px] font-bold tracking-tight text-ink">
            {wipe
              ? t("settings.storageSwitch.wipeTitle", "Delete your Knowledge Base from Hi & Hello storage?")
              : t("settings.storageSwitch.clearTitle", "Remove your Knowledge Base records?")}
          </h2>

          <div id="storage-switch-body">
            <p className="mt-3 text-center text-[13.5px] text-ink-muted">
              {wipe
                ? t("settings.storageSwitch.wipeIntro", "Moving to your own services deletes these for good:")
                : t("settings.storageSwitch.clearIntro", "Moving to Hi & Hello Managed Services removes our records of these:")}
            </p>
            <ul className="mx-auto mt-2 max-w-[320px] space-y-1.5">
              <li className="rounded-xl bg-[#F4F8F6] px-3 py-2 text-[13.5px] font-semibold text-ink">
                {counts.collections} {t("settings.storageSwitch.collections", "knowledge base(s), including any in the recycle bin")}
              </li>
              <li className="rounded-xl bg-[#F4F8F6] px-3 py-2 text-[13.5px] font-semibold text-ink">
                {counts.documents} {t("settings.storageSwitch.documents", "document(s)")}
              </li>
              <li className="rounded-xl bg-[#F4F8F6] px-3 py-2 text-[13.5px] font-semibold text-ink">
                {counts.agentLinks} {t("settings.storageSwitch.agentLinks", "link(s) to agents")}
              </li>
            </ul>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-ink-muted">
              {wipe ? (
                <>
                  <li>{t("settings.storageSwitch.wipePointFiles", "Your files and their search data are deleted from Hi & Hello storage. This cannot be undone.")}</li>
                  <li>{t("settings.storageSwitch.wipePointAfter", "Your own services are checked first. After this, you upload your documents again and they go to your own AWS and Pinecone.")}</li>
                </>
              ) : (
                <>
                  <li>{t("settings.storageSwitch.clearPointOwn", "Your own AWS and Pinecone accounts are not touched. Nothing is deleted there.")}</li>
                  <li>{t("settings.storageSwitch.clearPointAfter", "Your saved AWS and Pinecone details are removed from Hi & Hello. You enter them again if you switch back.")}</li>
                  <li>{t("settings.storageSwitch.clearPointUndo", "Your knowledge bases will be empty here. Upload your documents again to use them with Managed Services.")}</li>
                </>
              )}
            </ul>
          </div>

          <label htmlFor="storage-switch-type" className="mt-4 block text-[12.5px] font-semibold text-ink">
            {t("settings.storageSwitch.type", "Type")} <span className="rounded bg-[#FDECEA] px-1.5 py-0.5 font-mono text-[#B42318]">{WORD}</span> {t("settings.storageSwitch.typeTo", "to confirm")}
          </label>
          <input
            id="storage-switch-type"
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
                ? t("settings.storageSwitch.working", "Working…")
                : wipe
                  ? t("settings.storageSwitch.wipeButton", "Delete and switch")
                  : t("settings.storageSwitch.clearButton", "Remove and switch")}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
