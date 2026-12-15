"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { deletePhoneNumberPermanently, listPhoneNumbers, restorePhoneNumber, type PhoneNumberRecord } from "@/features/telephony/api/phone-numbers";
import { errorReason } from "@/features/agent-studio/api/knowledge";
import { PageLoader } from "@/components/ui/loader";
import { useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** The Recycle bin of the Telephony > Phone Numbers page: numbers that were deleted but not yet deleted
 * permanently. Restore puts one back (and re-registers it on the carrier's outbound trunk). Delete permanently
 * removes it from the database for good — no call history refers to a phone number, so nothing needs a
 * "Deleted number" placeholder the way Agents/Contacts do. Mirrors ContactRecycleBin / AgentRecycleBin. */
export function PhoneNumberRecycleBin({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { canEdit } = useAccess();
  const allowed = canEdit("telephony.phone_numbers");
  const [numbers, setNumbers] = useState<PhoneNumberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const allBox = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    listPhoneNumbers({ trash: true })
      .then((list) => {
        setNumbers(list);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const count = selected.size;
  const everything = numbers.length > 0 && count === numbers.length;
  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = count > 0 && !everything;
  }, [count, everything]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setSelected(everything ? new Set() : new Set(numbers.map((n) => n.id)));

  const run = async (targets: PhoneNumberRecord[], action: (id: string) => Promise<unknown>, doneWord: string, failedText: string) => {
    if (!allowed || busy || targets.length === 0) return;
    setBusy(true);
    setMessage(null);
    setNotice(null);
    const done = new Set<string>();
    const refused: string[] = [];
    for (const number of targets) {
      try {
        await action(number.id);
        done.add(number.id);
      } catch (err) {
        refused.push(`${number.number}: ${errorReason(err) || failedText}`);
      }
    }
    setNumbers((prev) => prev.filter((n) => !done.has(n.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !done.has(id))));
    if (targets.length > 1 && done.size > 0) setNotice(`${done.size} ${doneWord}`);
    if (refused.length > 0) setMessage(refused.join("\n"));
    setBusy(false);
  };

  const restore = (targets: PhoneNumberRecord[]) =>
    run(targets, restorePhoneNumber, t("telephony.phoneNumbers.bin.restoredCount", "restored"), t("telephony.phoneNumbers.bin.restoreFailed", "Failed to restore the number."));

  const purge = (targets: PhoneNumberRecord[]) => {
    if (!allowed || busy || targets.length === 0) return;
    const what = targets.length === 1 ? targets[0].number : `${targets.length} ${t("telephony.phoneNumbers.bin.numbersWord", "numbers")}`;
    const ok = window.confirm(t("telephony.phoneNumbers.bin.purgeConfirm", `Delete ${what} permanently? This cannot be undone.`));
    if (!ok) return;
    return run(targets, deletePhoneNumberPermanently, t("telephony.phoneNumbers.bin.purgedCount", "deleted permanently"), t("telephony.phoneNumbers.bin.purgeFailed", "Failed to delete the number."));
  };

  const chosen = numbers.filter((n) => selected.has(n.id));
  const small = "flex items-center gap-1 rounded-[9px] border px-2 py-1 text-[11.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10";
  const restoreCls = cn(small, "border-accent-deepblue-500/30 bg-white/70 text-accent-deepblue-600 hover:bg-accent-deepblue-500/10");
  const purgeCls = cn(small, "border-status-danger-text/30 bg-white/70 text-status-danger-text hover:bg-status-danger-bg");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <button
        type="button"
        onClick={onClose}
        className="flex items-center gap-1.5 self-start rounded-lg px-1 text-[13px] font-semibold text-accent-deepblue-600 max-md:min-h-10"
      >
        <ArrowLeft size={15} /> {t("telephony.phoneNumbers.bin.back", "Back to phone numbers")}
      </button>
      <p className="px-1 text-xs text-ink-muted">
        {t("telephony.phoneNumbers.bin.note", "Deleted numbers wait here. Restore one to use it again, or delete it permanently.")}
      </p>

      {numbers.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1">
          <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink max-md:min-h-10">
            <input ref={allBox} type="checkbox" checked={everything} onChange={toggleAll} disabled={!allowed || busy} className="h-4 w-4 accent-[#25AAE2]" />
            {t("telephony.phoneNumbers.bin.selectAll", "Select all")}
            {count > 0 && <span className="font-normal text-ink-muted">({count})</span>}
          </label>
          {count > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" disabled={!allowed || busy} onClick={() => restore(chosen)} className={restoreCls}>
                <RotateCcw size={12} /> {t("telephony.phoneNumbers.bin.restoreSelected", "Restore selected")}
              </button>
              <button type="button" disabled={!allowed || busy} onClick={() => purge(chosen)} className={purgeCls}>
                <Trash2 size={12} /> {t("telephony.phoneNumbers.bin.purgeSelected", "Delete selected permanently")}
              </button>
            </div>
          )}
        </div>
      )}

      {notice && (
        <p role="status" className="rounded-xl bg-accent-deepblue-500/10 px-3 py-2 text-xs text-accent-deepblue-600">
          {notice}
        </p>
      )}
      {message && (
        <p role="alert" className="whitespace-pre-line rounded-xl bg-status-danger-bg px-3 py-2 text-xs text-status-danger-text">
          {message}
        </p>
      )}
      <ul className="scrollbar-thin -mx-1.5 min-h-0 flex-1 list-none overflow-y-auto px-1.5">
        {loading && (
          <li>
            <PageLoader size="md" label={t("common.loading", "Loading…")} />
          </li>
        )}
        {!loading && failed && <li className="px-3 py-8 text-center text-sm text-status-danger-text">{t("telephony.phoneNumbers.bin.loadError", "Failed to load the Recycle bin.")}</li>}
        {!loading && !failed && numbers.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-muted">{t("telephony.phoneNumbers.bin.empty", "The Recycle bin is empty.")}</li>}
        {numbers.map((n) => (
          <li key={n.id} className={cn("mb-1 rounded-[14px] border bg-white/55 p-2.5", selected.has(n.id) ? "border-accent-deepblue-500/50" : "border-white/80")}>
            <div className="flex items-start gap-2.5">
              <input
                type="checkbox"
                checked={selected.has(n.id)}
                onChange={() => toggle(n.id)}
                disabled={!allowed || busy}
                aria-label={`${t("telephony.phoneNumbers.bin.select", "Select")} ${n.number}`}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#25AAE2]"
              />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[13.5px] text-ink">{n.number}</strong>
                <small className="block truncate text-[11.5px] text-ink-muted">
                  {n.label}
                  {n.deletedAt ? `${n.label ? " · " : ""}${t("telephony.phoneNumbers.bin.deletedOn", "Deleted")} ${new Date(n.deletedAt).toLocaleDateString()}` : ""}
                </small>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" disabled={!allowed || busy} onClick={() => restore([n])} className={restoreCls}>
                    <RotateCcw size={12} /> {t("telephony.phoneNumbers.bin.restore", "Restore")}
                  </button>
                  <button type="button" disabled={!allowed || busy} onClick={() => purge([n])} className={purgeCls}>
                    <Trash2 size={12} /> {t("telephony.phoneNumbers.bin.purge", "Delete permanently")}
                  </button>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
