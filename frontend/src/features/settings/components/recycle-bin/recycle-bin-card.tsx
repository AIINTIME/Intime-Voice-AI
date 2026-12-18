"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import {
  RECYCLE_BIN_KINDS,
  getRecycleBin,
  readConfirmRequired,
  recycleBinErrorMessage,
  saveRecycleBin,
  type RecycleBinKind,
  type RecycleBinSettings,
  type RecycleBinToDelete,
} from "@/features/settings/api/recycle-bin";
import { RecycleBinConfirmDialog } from "./recycle-bin-confirm-dialog";

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

const KIND_META: Record<RecycleBinKind, { title: string; hint: string }> = {
  agent: {
    title: "Agents",
    hint: "On: a deleted agent waits in its Recycle bin and can be restored. Off: deleting an agent is final.",
  },
  telephony: {
    title: "Telephony numbers",
    hint: "On: a deleted number waits in its Recycle bin and can be restored. Off: deleting a number is final.",
  },
  tools: {
    title: "Tools",
    hint: "On: a deleted tool waits in Deleted tools and can be restored. Off: deleting a tool is final.",
  },
  kb: {
    title: "Knowledge bases",
    hint: "On: a deleted knowledge base waits in its Recycle bin and can be restored. Off: deleting one is final.",
  },
  contact: {
    title: "Contacts",
    hint: "On: a deleted contact waits in its Recycle bin and can be restored. Off: deleting a contact is final.",
  },
};

/**
 * Settings > Data Compliance > Recycle Bin. Five boxes for the WHOLE company (not this person): for each kind, does
 * deleting it move the item to a recycle bin (restorable), or delete it for good right away? Checked: it goes to
 * the bin, as every delete always has. Unchecked: deleting is immediate and final — and turning the box off right
 * now deletes everything already sitting in that kind's bin, for good, after a warning naming the counts.
 *
 * Turning a box back on protects only what is deleted after that point: nothing purged while it was off comes back.
 * `embedded` draws it inside another card (the Data Compliance tab) with no card of its own and no title; the tab supplies the heading.
 */
export function RecycleBinCard({ embedded = false }: { embedded?: boolean } = {}) {
  const t = useT();
  const [saved, setSaved] = useState<RecycleBinSettings | null>(null);
  const [wanted, setWanted] = useState<Record<RecycleBinKind, boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirm, setConfirm] = useState<RecycleBinToDelete | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRecycleBin()
      .then((settings) => {
        if (cancelled) return;
        setSaved(settings);
        setWanted(Object.fromEntries(RECYCLE_BIN_KINDS.map((k) => [k, settings[k].enabled])) as Record<RecycleBinKind, boolean>);
      })
      .catch(() => {
        if (!cancelled) setError(t("settings.recycleBin.loadError", "The Recycle Bin setting could not be loaded."));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once
  }, []);

  const editable = !!saved && saved.available && saved.canChange && !busy && !!wanted;
  const changed = !!saved && !!wanted && RECYCLE_BIN_KINDS.some((k) => wanted[k] !== saved[k].enabled);

  const submit = async (confirmPurge: boolean) => {
    if (!wanted) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const next = await saveRecycleBin({ ...wanted, confirm: confirmPurge });
      setSaved(next);
      setWanted(Object.fromEntries(RECYCLE_BIN_KINDS.map((k) => [k, next[k].enabled])) as Record<RecycleBinKind, boolean>);
      setConfirm(null);
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    } catch (e) {
      const needed = readConfirmRequired(e);
      if (needed) setConfirm(needed);
      else setError(recycleBinErrorMessage(e, t("settings.recycleBin.saveError", "The Recycle Bin setting could not be saved.")));
    } finally {
      setBusy(false);
    }
  };

  const cancelConfirm = () => {
    setConfirm(null);
    setError(null);
    if (saved) setWanted(Object.fromEntries(RECYCLE_BIN_KINDS.map((k) => [k, saved[k].enabled])) as Record<RecycleBinKind, boolean>);
  };

  const box = (kind: RecycleBinKind) => {
    const meta = KIND_META[kind];
    const checked = wanted?.[kind] ?? true;
    const current = saved?.[kind];
    return (
      <label
        key={kind}
        htmlFor={`recycle-bin-${kind}`}
        className={cn(
          "flex items-start gap-3",
          embedded ? "rounded-lg px-2 py-2.5 transition-colors hover:bg-ink/5" : "rounded-xl bg-base p-3 shadow-neu-raised-sm",
          editable ? "cursor-pointer" : "cursor-default opacity-80",
        )}
      >
        <input
          id={`recycle-bin-${kind}`}
          type="checkbox"
          checked={checked}
          disabled={!editable}
          onChange={(e) => setWanted((prev) => (prev ? { ...prev, [kind]: e.target.checked } : prev))}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#25AAE2]"
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">{t(`settings.recycleBin.kind.${kind}.title`, meta.title)}</span>
          <span className="mt-0.5 block text-xs text-ink-muted">{t(`settings.recycleBin.kind.${kind}.hint`, meta.hint)}</span>
          {current?.enabled && current.updatedAt && formatDate(current.updatedAt) && (
            <span className="mt-1 block text-[11px] text-ink-muted/80">
              {t("settings.recycleBin.since", "On since")} {formatDate(current.updatedAt)}
            </span>
          )}
          {current && !current.enabled && current.updatedAt && formatDate(current.updatedAt) && (
            <span className="mt-1 block text-[11px] text-status-danger">
              {t("settings.recycleBin.offSince", "Off since")} {formatDate(current.updatedAt)}
            </span>
          )}
        </span>
      </label>
    );
  };

  const Wrapper = embedded ? "div" : GlassCard;
  return (
    <Wrapper {...(embedded ? {} : { className: "p-4 max-sm:p-4" })}>
      {!embedded && <h4 className="font-display text-sm font-bold text-ink">{t("settings.recycleBin.title", "Recycle Bin")}</h4>}
      <p className={cn("text-xs text-ink-muted", !embedded && "mt-0.5")}>
        {t(
          "settings.recycleBin.description",
          "One choice per kind, for your whole organization. On (the default) keeps a deleted item in its recycle bin, restorable, until someone deletes it again for good. Off deletes it immediately and permanently, with no recycle bin stage at all."
        )}
      </p>

      {saved && !saved.available && (
        <p className="mt-3 text-xs text-status-danger" role="status">
          {t("settings.recycleBin.unavailable", "The Recycle Bin setting is not available yet. The database update has not been applied.")}
        </p>
      )}
      {saved && saved.available && !saved.canChange && (
        <p className="mt-3 text-xs text-ink-muted" role="status">
          {t("settings.recycleBin.readOnly", "Only an Admin can change this.")}
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">{RECYCLE_BIN_KINDS.map(box)}</div>

      <p className="mt-3 text-[11px] text-ink-muted/80">
        {t(
          "settings.recycleBin.note",
          "Turning a box off deletes everything already in that kind's recycle bin, for good, once you confirm. Turning it back on only protects what you delete from then on."
        )}
      </p>

      {confirm && <RecycleBinConfirmDialog toDelete={confirm} busy={busy} error={error} onCancel={cancelConfirm} onConfirm={() => void submit(true)} />}

      {error && !confirm && (
        <p className="mt-3 text-xs text-status-danger" role="alert">
          {error}
        </p>
      )}

      {!confirm && (
        <div className="mt-3">
          <button
            onClick={() => void submit(false)}
            disabled={!editable || !changed}
            className="rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10"
          >
            {done ? t("common.saved", "Saved") + " ✓" : t("settings.recycleBin.save", "Save Recycle Bin settings")}
          </button>
        </div>
      )}
    </Wrapper>
  );
}
