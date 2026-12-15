"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { deleteContactPermanently, listContacts, restoreContact, type Contact } from "@/features/calls/api/contacts";
import { errorReason } from "@/features/agent-studio/api/knowledge";
import { PageLoader } from "@/components/ui/loader";
import { useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** The Recycle bin of the Contacts page: contacts that were deleted but not yet deleted permanently. Restore puts
 * one back. Delete permanently removes it from the database for good; its calls and scheduled calls stay and show
 * "Deleted contact". One contact at a time, or several: tick the boxes (or "Select all") and use the buttons above
 * the list. Mirrors agent-studio's AgentRecycleBin. */
export function ContactRecycleBin({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { canEdit } = useAccess();
  const allowed = canEdit("contacts.main");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const allBox = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    listContacts({ trash: true, pageSize: 100 })
      .then((res) => {
        setContacts(res.contacts);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const count = selected.size;
  const everything = contacts.length > 0 && count === contacts.length;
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
  const toggleAll = () => setSelected(everything ? new Set() : new Set(contacts.map((c) => c.id)));

  const nameOf = (c: Contact) => c.name || t("calls.contacts.bin.unnamed", "Unnamed contact");

  /** Runs `action` on each contact in turn. Removes the ones that worked from the list; reports the ones that were refused. */
  const run = async (targets: Contact[], action: (id: string) => Promise<unknown>, doneWord: string, failedText: string) => {
    if (!allowed || busy || targets.length === 0) return;
    setBusy(true);
    setMessage(null);
    setNotice(null);
    const done = new Set<string>();
    const refused: string[] = [];
    for (const contact of targets) {
      try {
        await action(contact.id);
        done.add(contact.id);
      } catch (err) {
        refused.push(`${nameOf(contact)}: ${errorReason(err) || failedText}`);
      }
    }
    setContacts((prev) => prev.filter((c) => !done.has(c.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !done.has(id))));
    if (targets.length > 1 && done.size > 0) setNotice(`${done.size} ${doneWord}`);
    if (refused.length > 0) setMessage(refused.join("\n"));
    setBusy(false);
  };

  const restore = (targets: Contact[]) =>
    run(targets, restoreContact, t("calls.contacts.bin.restoredCount", "restored"), t("calls.contacts.bin.restoreFailed", "Failed to restore the contact."));

  const purge = (targets: Contact[]) => {
    if (!allowed || busy || targets.length === 0) return;
    const what = targets.length === 1 ? `"${nameOf(targets[0])}"` : `${targets.length} ${t("calls.contacts.bin.contactsWord", "contacts")}`;
    const ok = window.confirm(
      t("calls.contacts.bin.purgeConfirm", `Delete ${what} permanently? This cannot be undone. Their calls and scheduled calls stay and show "Deleted contact".`)
    );
    if (!ok) return;
    return run(targets, deleteContactPermanently, t("calls.contacts.bin.purgedCount", "deleted permanently"), t("calls.contacts.bin.purgeFailed", "Failed to delete the contact."));
  };

  const chosen = contacts.filter((c) => selected.has(c.id));
  const small = "flex items-center gap-1 rounded-[9px] border px-2 py-1 text-[11.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10";
  const restoreCls = cn(small, "border-accent-violet-500/30 bg-white/70 text-accent-violet-600 hover:bg-accent-violet-500/10");
  const purgeCls = cn(small, "border-status-danger-text/30 bg-white/70 text-status-danger-text hover:bg-status-danger-bg");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <button
        type="button"
        onClick={onClose}
        className="flex items-center gap-1.5 self-start rounded-lg px-1 text-[13px] font-semibold text-accent-violet-600 max-md:min-h-10"
      >
        <ArrowLeft size={15} /> {t("calls.contacts.bin.back", "Back to contacts")}
      </button>
      <p className="px-1 text-xs text-ink-muted">
        {t("calls.contacts.bin.note", "Deleted contacts wait here. Restore one to use it again, or delete it permanently. Calls that used it stay.")}
      </p>

      {contacts.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1">
          <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink max-md:min-h-10">
            <input ref={allBox} type="checkbox" checked={everything} onChange={toggleAll} disabled={!allowed || busy} className="h-4 w-4 accent-[#297b55]" />
            {t("calls.contacts.bin.selectAll", "Select all")}
            {count > 0 && <span className="font-normal text-ink-muted">({count})</span>}
          </label>
          {count > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" disabled={!allowed || busy} onClick={() => restore(chosen)} className={restoreCls}>
                <RotateCcw size={12} /> {t("calls.contacts.bin.restoreSelected", "Restore selected")}
              </button>
              <button type="button" disabled={!allowed || busy} onClick={() => purge(chosen)} className={purgeCls}>
                <Trash2 size={12} /> {t("calls.contacts.bin.purgeSelected", "Delete selected permanently")}
              </button>
            </div>
          )}
        </div>
      )}

      {notice && (
        <p role="status" className="rounded-xl bg-accent-violet-500/10 px-3 py-2 text-xs text-accent-violet-600">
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
        {!loading && failed && <li className="px-3 py-8 text-center text-sm text-status-danger-text">{t("calls.contacts.bin.loadError", "Failed to load the Recycle bin.")}</li>}
        {!loading && !failed && contacts.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-muted">{t("calls.contacts.bin.empty", "The Recycle bin is empty.")}</li>}
        {contacts.map((c) => (
          <li key={c.id} className={cn("mb-1 rounded-[14px] border bg-white/55 p-2.5", selected.has(c.id) ? "border-accent-violet-500/50" : "border-white/80")}>
            <div className="flex items-start gap-2.5">
              <input
                type="checkbox"
                checked={selected.has(c.id)}
                onChange={() => toggle(c.id)}
                disabled={!allowed || busy}
                aria-label={`${t("calls.contacts.bin.select", "Select")} ${nameOf(c)}`}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#297b55]"
              />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[13.5px] text-ink">{nameOf(c)}</strong>
                <small className="block truncate text-[11.5px] text-ink-muted">
                  {c.phone}
                  {c.deletedAt ? ` · ${t("calls.contacts.bin.deletedOn", "Deleted")} ${new Date(c.deletedAt).toLocaleDateString()}` : ""}
                </small>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" disabled={!allowed || busy} onClick={() => restore([c])} className={restoreCls}>
                    <RotateCcw size={12} /> {t("calls.contacts.bin.restore", "Restore")}
                  </button>
                  <button type="button" disabled={!allowed || busy} onClick={() => purge([c])} className={purgeCls}>
                    <Trash2 size={12} /> {t("calls.contacts.bin.purge", "Delete permanently")}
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
