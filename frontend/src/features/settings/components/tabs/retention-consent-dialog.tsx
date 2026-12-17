"use client";

import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { useT } from "@/lib/i18n/language-provider";
import { RETENTION_CONSENT_VERSION, type RetentionConsentForm } from "@/features/settings/api/retention";

const inputCls =
  "w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-[13.5px] text-ink placeholder:text-ink-muted/60 outline-none transition focus:border-[#25AAE2] focus:ring-4 focus:ring-[#25AAE2]/15";

/**
 * The consent form shown when a retention box is turned on. It records that the organisation allows the platform's Super Admin to keep,
 * and on request restore, what it deletes from its recycle bin. Accept needs the organisation, the designation and the tick. The server
 * stores who agreed, the wording version, and where it came from. Escape, the backdrop and Cancel close it (not while saving).
 * If the wording below changes, change RETENTION_CONSENT_VERSION (api/retention.ts and backend app/models/user.py) in the same commit.
 * `inline` shows the same form as a flat section inside the page (the Data Compliance tab) instead of a popup: no backdrop, no card, and
 * it scrolls into view when it appears.
 */
export function RetentionConsentDialog({
  tools,
  kb,
  email,
  defaultOrganisation,
  defaultDesignation,
  busy,
  error,
  inline = false,
  onCancel,
  onAccept,
}: {
  tools: boolean;
  kb: boolean;
  email: string;
  defaultOrganisation: string;
  defaultDesignation: string;
  busy: boolean;
  error: string | null;
  inline?: boolean;
  onCancel: () => void;
  onAccept: (form: RetentionConsentForm) => void;
}) {
  const t = useT();
  const [organisation, setOrganisation] = useState(defaultOrganisation);
  const [designation, setDesignation] = useState(defaultDesignation);
  const [agree, setAgree] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (inline) sectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [inline]);

  useEffect(() => {
    if (inline) return; // a section in the page has no popup to close with Escape
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (!busy) onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel, inline]);

  const what =
    tools && kb
      ? t("settings.retention.consent.whatBoth", "tools and knowledge bases")
      : tools
        ? t("settings.retention.consent.whatTools", "tools")
        : t("settings.retention.consent.whatKb", "knowledge bases");
  const filled = organisation.trim().length >= 2 && designation.trim().length >= 2;
  const canAccept = agree && filled && !busy;
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

  const content = (
    <>
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E6F6FD] text-[#0B2756]" aria-hidden="true">
              <ShieldCheck size={22} strokeWidth={2} />
            </span>
            <div>
              <h2 id="retention-consent-title" className="font-display text-[19px] font-bold tracking-tight text-ink">
                {t("settings.retention.consent.title", "Allow the Super Admin to keep and restore what you delete?")}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-ink-muted">{t("settings.retention.consent.subtitle", "Retention consent for your whole organization")}</p>
            </div>
          </div>

          <div id="retention-consent-body" className={inline ? "mt-4 border-l-2 border-[#cfe3d8] pl-3.5 text-[13px] leading-relaxed text-ink" : "mt-4 rounded-xl bg-[#F4F8F6] p-3.5 text-[13px] leading-relaxed text-ink"}>
            <p>
              {t(
                "settings.retention.consent.declaration",
                "On behalf of the organisation, I authorise the platform's Super Admin to keep, and on the organisation's request restore, the {what} the organisation deletes from its recycle bin, from the date of this consent."
              ).replace("{what}", what)}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[12.5px] text-ink-muted">
              <li>{t("settings.retention.consent.pointFrom", "It covers only what is deleted after you accept. Earlier deletions are not covered.")}</li>
              <li>{t("settings.retention.consent.pointOwn", "Items still in your own recycle bin can always be restored by you.")}</li>
              <li>{t("settings.retention.consent.pointWithdraw", "I can withdraw this at any time. Withdrawing deletes what is held for good.")}</li>
            </ul>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="retention-organisation" className="mb-1 block text-[12.5px] font-bold text-ink">
                {t("settings.retention.consent.organisation", "Company / organisation name")}
              </label>
              <input id="retention-organisation" type="text" maxLength={200} value={organisation} disabled={busy} onChange={(e) => setOrganisation(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="retention-designation" className="mb-1 block text-[12.5px] font-bold text-ink">
                {t("settings.retention.consent.designation", "Authorised representative / designation")}
              </label>
              <input id="retention-designation" type="text" maxLength={120} placeholder="e.g. Director" value={designation} disabled={busy} onChange={(e) => setDesignation(e.target.value)} className={inputCls} />
            </div>
          </div>

          <p className="mt-3 text-[12.5px] text-ink-muted">
            {t("settings.retention.consent.signing", "Signing as")} <strong className="font-semibold text-ink">{email}</strong> · {today}
          </p>

          <label className={inline ? "mt-3 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-ink/5" : `mt-3 flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${agree ? "border-[#25AAE2] bg-[#E6F6FD]" : "border-ink/15 bg-white hover:border-[#25AAE2]/60"}`}>
            <input type="checkbox" checked={agree} disabled={busy} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#25AAE2]" />
            <span>
              <span className="block text-[13.5px] font-bold text-ink">{t("settings.retention.consent.agree", "I agree and give consent on behalf of the organisation")}</span>
              <span className="mt-0.5 block text-[12px] text-ink-muted">
                {t("settings.retention.consent.authorised", "I am authorised to do this for the organisation named above, and I have read this consent.")}
              </span>
            </span>
          </label>

          {error && (
            <p role="alert" className="mt-3 rounded-xl border border-[#F3C6C2] bg-[#FDECEA] px-3 py-2 text-[12.5px] font-semibold text-[#B42318]">
              {error}
            </p>
          )}

          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="h-11 flex-1 rounded-xl border border-ink/15 bg-white text-[13.5px] font-semibold text-ink transition-colors hover:bg-[#F4F8F6] disabled:opacity-50"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              onClick={() => onAccept({ organisationName: organisation.trim(), designation: designation.trim(), agree, version: RETENTION_CONSENT_VERSION })}
              disabled={!canAccept}
              className="h-11 flex-1 rounded-xl bg-gradient-settings text-[13.5px] font-semibold text-white shadow-neu-raised-sm transition-all disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? t("settings.retention.consent.saving", "Saving…") : t("settings.retention.consent.accept", "Accept and save")}
            </button>
          </div>
    </>
  );

  if (inline) {
    return (
      <section ref={sectionRef} aria-labelledby="retention-consent-title" className="min-w-0 border-t border-[#e3efe8] pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        {content}
      </section>
    );
  }

  return (
    <Portal>
      <div role="dialog" aria-modal="true" aria-labelledby="retention-consent-title" aria-describedby="retention-consent-body" className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6">
        <div className="absolute inset-0 bg-black/55" onClick={() => !busy && onCancel()} />
        <div data-state="open" className="menu-pop relative z-10 max-h-[92vh] w-full max-w-[520px] overflow-y-auto rounded-[24px] bg-white px-5 pb-6 pt-7 shadow-[0_24px_60px_rgba(0,0,0,0.35)] sm:px-7">
          {content}
        </div>
      </div>
    </Portal>
  );
}
