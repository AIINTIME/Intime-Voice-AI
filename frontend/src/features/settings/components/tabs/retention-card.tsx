"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { useAuth } from "@/lib/auth/auth-context";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import {
  getRetention,
  readConfirmRequired,
  retentionErrorMessage,
  saveRetention,
  type RetentionConfirm,
  type RetentionConsentForm,
  type RetentionSettings,
} from "@/features/settings/api/retention";
import { RetentionConfirmDialog } from "./retention-confirm-dialog";
import { RetentionConsentDialog } from "./retention-consent-dialog";

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Settings > Personalization > Retention. Two boxes for the WHOLE company (not this person): may the platform's Super Admin restore the
 * company's tools and knowledge bases after the company has deleted them from its own recycle bin? Checked: yes, from the moment it is
 * saved. Unchecked: a deletion from the recycle bin is final. Unchecking deletes what the platform is still holding, after a warning.
 *
 * Save flow: a box turned ON opens the consent form (retention-consent-dialog) first; the server stores who agreed. A box turned OFF with
 * purged items still held makes the server answer 409 with the counts, which opens the delete warning (retention-confirm-dialog).
 */
export function RetentionCard() {
  const t = useT();
  const { user } = useAuth();
  const [saved, setSaved] = useState<RetentionSettings | null>(null);
  const [tools, setTools] = useState(false);
  const [kb, setKb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirm, setConfirm] = useState<RetentionConfirm | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consent, setConsent] = useState<RetentionConsentForm | null>(null);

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
  // A box going from off to on needs the consent form.
  const turningOn = !!saved && ((tools && !saved.toolsConsent) || (kb && !saved.kbConsent));

  const submit = async (confirmDelete: boolean, form: RetentionConsentForm | null = consent) => {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const next = await saveRetention({ toolsConsent: tools, kbConsent: kb, confirmDelete, ...(turningOn && form ? { consent: form } : {}) });
      setSaved(next);
      setTools(next.toolsConsent);
      setKb(next.kbConsent);
      setConfirm(null);
      setConsentOpen(false);
      setConsent(null);
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    } catch (e) {
      const needed = readConfirmRequired(e);
      if (needed) {
        setConsentOpen(false);
        setConfirm(needed);
      } else setError(retentionErrorMessage(e, t("settings.retention.saveError", "The retention setting could not be saved.")));
    } finally {
      setBusy(false);
    }
  };

  const onSave = () => {
    if (turningOn) setConsentOpen(true);
    else void submit(false);
  };

  const cancelConfirm = () => {
    setConfirm(null);
    setConsentOpen(false);
    setConsent(null);
    setError(null);
    if (saved) {
      setTools(saved.toolsConsent);
      setKb(saved.kbConsent);
    }
  };

  const box = (id: string, checked: boolean, onChange: (v: boolean) => void, title: string, hint: string, since: string | null, by: string | null | undefined) => (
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
            {by ? ` · ${t("settings.retention.consentBy", "Consent given by")} ${by}` : ""}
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
          saved?.toolsConsent ? formatDate(saved.toolsConsentUpdatedAt) : null,
          saved?.toolsConsent ? saved.toolsConsentBy : null
        )}
        {box(
          "retention-kb",
          kb,
          setKb,
          t("settings.retention.kb", "Knowledge base retention"),
          t("settings.retention.kbHint", "Checked: a knowledge base you delete from its recycle bin can be restored by the Super Admin. Unchecked: it is deleted for good, with its documents."),
          saved?.kbConsent ? formatDate(saved.kbConsentUpdatedAt) : null,
          saved?.kbConsent ? saved.kbConsentBy : null
        )}
      </div>

      <p className="mt-3 text-[11px] text-ink-muted/80">
        {t(
          "settings.retention.note",
          "Checking starts from the moment you save: what was deleted before is not restorable by the Super Admin. Items still in your own recycle bin can always be restored by you."
        )}
      </p>

      {consentOpen && (
        <RetentionConsentDialog
          tools={tools && !saved?.toolsConsent}
          kb={kb && !saved?.kbConsent}
          email={user?.email ?? ""}
          defaultOrganisation={user?.consent?.organisationName ?? user?.tenant?.name ?? ""}
          defaultDesignation={user?.consent?.designation ?? ""}
          busy={busy}
          error={error}
          onCancel={cancelConfirm}
          onAccept={(form) => {
            setConsent(form);
            void submit(false, form);
          }}
        />
      )}
      {confirm && <RetentionConfirmDialog counts={confirm} busy={busy} error={error} onCancel={cancelConfirm} onConfirm={() => void submit(true)} />}

      {error && !consentOpen && !confirm && (
        <p className="mt-3 text-xs text-status-danger" role="alert">
          {error}
        </p>
      )}

      {!confirm && !consentOpen && (
        <div className="mt-3">
          <button
            onClick={onSave}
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
