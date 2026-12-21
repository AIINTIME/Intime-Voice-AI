"use client";

import { useState, type ReactNode } from "react";
import { Eye, FileText, ShieldCheck, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { authErrorMessage, withdrawConsent } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import { isAdmin } from "@/lib/auth/roles";
import { AGREEMENT_TITLE, AgreementText } from "./agreement-content";

function fmt(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Detail({ label, children, muted }: { label: string; children: ReactNode; muted: string }) {
  return (
    <div className="min-w-0">
      <dt className={`text-[12px] font-semibold uppercase tracking-[0.08em] ${muted}`}>{label}</dt>
      <dd className="mt-1 break-words text-[15px] font-medium sm:truncate">{children}</dd>
    </div>
  );
}

export function ConsentPanel({ variant, readOnly = false }: { variant: "glass" | "settings" | "settings-compact"; readOnly?: boolean }) {
  const { user, logout } = useAuth();
  const [viewOpen, setViewOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const consent = user?.consent;
  if (!user || !consent?.enabled || !consent.accepted) return null;

  const covered = !!consent.coveredByOrganisation;
  const canWithdraw = isAdmin(user) && !readOnly; // the Settings page at View: the agreement can be read, not withdrawn
  const glass = variant === "glass";
  const compact = variant === "settings-compact";
  const muted = glass || compact ? "text-slate-400" : "text-ink-muted";
  const strong = glass || compact ? "text-[#0c1c15]" : "text-ink";
  const soft = glass || compact ? "text-slate-500" : "text-ink-muted";

  const secondaryBtn = glass
    ? "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white bg-white/80 px-5 text-[14.5px] font-bold text-[#0c1c15] shadow-[0_4px_14px_rgba(41,123,85,0.12),inset_0_1px_0_#fff] transition hover:bg-white"
    : "inline-flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink max-sm:min-h-10";
  const dangerBtn = glass
    ? "inline-flex h-11 items-center justify-center rounded-full border border-red-200 bg-white/80 px-5 text-[14.5px] font-bold text-red-600 transition hover:bg-red-50"
    : "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 max-sm:min-h-10";

  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      await withdrawConsent();
      logout();
    } catch (e) {
      setError(authErrorMessage(e, "Could not withdraw your consent. Please try again."));
      setBusy(false);
    }
  }

  const actionButtons = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setViewOpen(true)} className={secondaryBtn}>
        <Eye className="h-4 w-4" aria-hidden="true" />
        {compact ? "View Agreement" : "View agreement"}
      </button>
      {canWithdraw && (
        <button type="button" onClick={() => { setError(null); setWithdrawOpen(true); }} className={dangerBtn}>
          {compact && <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {compact ? "Withdraw Consent" : "Withdraw consent"}
        </button>
      )}
    </div>
  );

  const body = (
    <>
      {compact ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 id="consent-panel-title" className={`text-[17px] font-bold tracking-tight ${strong}`}>Agreement &amp; consent</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-200"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Accepted</span>
            </div>
            <p className={`mt-1 max-w-[650px] text-[11px] leading-snug ${soft}`}>
              {covered ? "You accepted the Corporate / Business User Consent & Declaration for your organization." : `You accepted the ${AGREEMENT_TITLE} for your organisation.`} You can read it again or withdraw your consent at any time.
            </p>
          </div>
          <div className="shrink-0">{actionButtons}</div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="consent-panel-title" className={`text-[18px] font-bold tracking-tight ${strong}`}>Agreement &amp; consent</h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700 ring-1 ring-emerald-200"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Accepted</span>
          </div>
          <div className="mt-3">{actionButtons}</div>
          <p className={`mt-3 max-w-[640px] text-[14px] leading-relaxed ${soft}`}>
            {covered ? `Your organisation's Admin accepted the ${AGREEMENT_TITLE} for your organisation, and it covers your account. Only an Admin can withdraw it.` : `You accepted the ${AGREEMENT_TITLE} for your organisation. You can read it again or withdraw your consent at any time. If you withdraw it, your team cannot use the app until an Admin accepts it again.`}
          </p>
          <dl className={`mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 ${strong}`}>
            <Detail label="Organisation" muted={muted}>{consent.organisationName ?? "—"}</Detail>
            {!consent.coveredByOrganisation && <Detail label="Designation" muted={muted}>{consent.designation ?? "—"}</Detail>}
            <Detail label={consent.coveredByOrganisation ? "Accepted by your Admin on" : "Accepted on"} muted={muted}>{fmt(consent.acceptedAt)}</Detail>
            <Detail label="Agreement version" muted={muted}>{consent.version}</Detail>
          </dl>
        </>
      )}

      <Modal
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        title={AGREEMENT_TITLE}
        subtitle={`Version ${consent.version} · accepted ${fmt(consent.acceptedAt)}`}
        width="max-w-3xl"
        footer={<button type="button" onClick={() => setViewOpen(false)} className={secondaryBtn}>Close</button>}
      >
        <AgreementText />
      </Modal>

      <Modal
        open={withdrawOpen}
        onClose={() => (busy ? undefined : setWithdrawOpen(false))}
        title="Withdraw your consent?"
        subtitle="You will be signed out right away."
        width="max-w-lg"
        footer={
          <>
            <button type="button" onClick={() => setWithdrawOpen(false)} disabled={busy} className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink disabled:opacity-60">Cancel</button>
            <button type="button" onClick={withdraw} disabled={busy} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-60">{busy ? "Withdrawing…" : "Withdraw & sign out"}</button>
          </>
        }
      >
        <div className="space-y-3 text-[14.5px] leading-relaxed text-ink-muted">
          <p>Without your consent you cannot use Hi &amp; Hello. The agreement will be shown again the next time you sign in.</p>
          <p>Everyone in your organisation is affected: your team will not be able to log in or use the app until an Admin accepts the agreement again.</p>
          <p>We keep a record that you withdrew your consent. To ask for your data to be exported or deleted, email support@intimeinc.co.in.</p>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-600">{error}</p>}
        </div>
      </Modal>
    </>
  );

  return glass ? (
    <section aria-labelledby="consent-panel-title" className="rounded-[28px] border border-white/90 bg-white/65 p-6 shadow-[0_24px_60px_-28px_rgba(41,123,85,0.4),inset_0_1px_0_#fff] backdrop-blur-2xl sm:p-8">{body}</section>
  ) : compact ? (
    <section aria-labelledby="consent-panel-title" className="glass-card p-4 sm:px-5 sm:py-3.5">{body}</section>
  ) : (
    <section aria-labelledby="consent-panel-title" className="mt-8 max-w-2xl border-t border-black/5 pt-6">{body}</section>
  );
}
