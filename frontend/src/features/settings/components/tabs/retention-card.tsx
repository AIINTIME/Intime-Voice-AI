"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import {
  getRetention,
  readConfirmRequired,
  retentionErrorMessage,
  saveRetention,
  type RetentionConfirm,
  type RetentionSettings,
} from "@/features/settings/api/retention";

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Settings > Personalization > Retention. Two boxes for the WHOLE company (not this person): may the platform's Super Admin restore the
 * company's tools and knowledge bases after the company has deleted them from its own recycle bin? Checked: yes, from the moment it is
 * saved. Unchecked: a deletion from the recycle bin is final. Unchecking deletes what the platform is still holding, after a warning.
 */
export function RetentionCard() {
  const t = useT();
  const [saved, setSaved] = useState<RetentionSettings | null>(null);
  const [tools, setTools] = useState(false);
  const [kb, setKb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirm, setConfirm] = useState<RetentionConfirm | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRetention()
      .then((settings) => {
        if (cancelled) return;
        setSaved(settings);
        setTools(settings.toolsConsent);
        setKb(settings.kbConsent);
      })
      .catch(() => {
        if (!cancelled) setError(t("settings.retention.loadError", "The retention setting could not be loaded."));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once
  }, []);

  const editable = !!saved && saved.available && saved.canChange && !busy;
  const changed = !!saved && (tools !== saved.toolsConsent || kb !== saved.kbConsent);

  const submit = async (confirmDelete: boolean) => {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const next = await saveRetention({ toolsConsent: tools, kbConsent: kb, confirmDelete });
      setSaved(next);
      setTools(next.toolsConsent);
      setKb(next.kbConsent);
      setConfirm(null);
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    } catch (e) {
      const needed = readConfirmRequired(e);
      if (needed) setConfirm(needed);
      else setError(retentionErrorMessage(e, t("settings.retention.saveError", "The retention setting could not be saved.")));
    } finally {
      setBusy(false);
    }
  };

  const cancelConfirm = () => {
    setConfirm(null);
    if (saved) {
      setTools(saved.toolsConsent);
      setKb(saved.kbConsent);
    }
  };

  const box = (id: string, checked: boolean, onChange: (v: boolean) => void, title: string, hint: string, since: string | null) => (
    <label htmlFor={id} className={cn("flex items-start gap-3 rounded-xl bg-base p-3 shadow-neu-raised-sm", editable ? "cursor-pointer" : "cursor-default opacity-80")}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={!editable}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[#25AAE2]"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{hint}</span>
        {since && checked && (
          <span className="mt-1 block text-[11px] text-ink-muted/80">
            {t("settings.retention.since", "On since")} {since}
          </span>
        )}
      </span>
    </label>
  );

  return (
    <GlassCard className="p-4 max-sm:p-4">
      <h4 className="font-display text-sm font-bold text-ink">{t("settings.retention.title", "Retention")}</h4>
      <p className="mt-0.5 text-xs text-ink-muted">
        {t(
          "settings.retention.description",
          "Applies to your whole organization, not only to you. Decide if the platform's Super Admin can restore what you delete for good from the recycle bin."
        )}
      </p>

      {saved && !saved.available && (
        <p className="mt-3 text-xs text-status-danger" role="status">
          {t("settings.retention.unavailable", "Retention is not available yet. The database update has not been applied.")}
        </p>
      )}
      {saved && saved.available && !saved.canChange && (
        <p className="mt-3 text-xs text-ink-muted" role="status">
          {t("settings.retention.readOnly", "Only an Admin can change this.")}
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        {box(
          "retention-tools",
          tools,
          setTools,
          t("settings.retention.tools", "Tools retention"),
          t("settings.retention.toolsHint", "Checked: a tool you delete from Deleted tools can be restored by the Super Admin. Unchecked: it is deleted for good."),
          saved?.toolsConsent ? formatDate(saved.toolsConsentUpdatedAt) : null
        )}
        {box(
          "retention-kb",
          kb,
          setKb,
          t("settings.retention.kb", "Knowledge base retention"),
          t("settings.retention.kbHint", "Checked: a knowledge base you delete from its recycle bin can be restored by the Super Admin. Unchecked: it is deleted for good, with its documents."),
          saved?.kbConsent ? formatDate(saved.kbConsentUpdatedAt) : null
        )}
      </div>

      <p className="mt-3 text-[11px] text-ink-muted/80">
        {t(
          "settings.retention.note",
          "Checking starts from the moment you save: what was deleted before is not restorable by the Super Admin. Items still in your own recycle bin can always be restored by you."
        )}
      </p>

      {confirm && (
        <div className="mt-3 rounded-xl border border-status-danger/40 bg-status-danger/5 p-3" role="alert">
          <p className="flex items-center gap-2 text-sm font-semibold text-status-danger">
            <AlertTriangle size={15} aria-hidden /> {t("settings.retention.warningTitle", "This deletes data for good")}
          </p>
          <p className="mt-1 text-xs text-ink">
            {t("settings.retention.warningBody", "Unchecking removes what the platform is still holding for you. It cannot be undone:")}
          </p>
          <ul className="mt-1 list-disc pl-5 text-xs text-ink">
            {confirm.toolsToDelete > 0 && (
              <li>
                {confirm.toolsToDelete} {t("settings.retention.warningTools", "deleted tool(s)")}
              </li>
            )}
            {confirm.kbToDelete > 0 && (
              <li>
                {confirm.kbToDelete} {t("settings.retention.warningKb", "deleted knowledge base(s), with their documents")}
              </li>
            )}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => submit(true)}
              disabled={busy}
              className="rounded-xl bg-status-danger px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm disabled:opacity-60 max-sm:min-h-10"
            >
              {t("settings.retention.confirm", "Delete and save")}
            </button>
            <button
              onClick={cancelConfirm}
              disabled={busy}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink disabled:opacity-60 max-sm:min-h-10"
            >
              {t("common.cancel", "Cancel")}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="mt-3 text-xs text-status-danger" role="alert">
          {error}
        </p>
      )}

      {!confirm && (
        <div className="mt-3">
          <button
            onClick={() => submit(false)}
            disabled={!editable || !changed}
            className="rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10"
          >
            {done ? t("common.saved", "Saved") + " ✓" : t("settings.retention.save", "Save retention")}
          </button>
        </div>
      )}
    </GlassCard>
  );
}
