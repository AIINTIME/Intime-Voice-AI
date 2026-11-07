"use client";

import { useState, type ReactNode } from "react";
import { FileText, ShieldCheck } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { authErrorMessage, withdrawConsent } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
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
      <dd className="mt-1 truncate text-[15px] font-medium">{children}</dd>
    </div>
  );
}

/**
 * "Agreement & consent" in a person's profile: what they agreed to (organisation, designation, when), a way to read
 * the agreement again, and a way to withdraw it. Withdrawing signs them out; the agreement is asked for again at the
 * next sign-in. `glass` fits the coming-soon page, `settings` fits the Settings → Profile tab.
 */
export function ConsentPanel({ variant }: { variant: "glass" | "settings" }) {
  const { user, logout } = useAuth();
  const [viewOpen, setViewOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const consent = user?.consent;
  if (!user || !consent?.enabled || !consent.accepted) return null;

  const glass = variant === "glass";
  const muted = glass ? "text-slate-400" : "text-ink-muted dark:text-ink-dark-muted";
  const strong = glass ? "text-[#0b1739]" : "text-ink dark:text-ink-dark";
  const soft = glass ? "text-slate-500" : "text-ink-muted dark:text-ink-dark-muted";

  const secondaryBtn = glass
    ? "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white bg-white/80 px-5 text-[14.5px] font-bold text-[#0b1739] shadow-[0_4px_14px_rgba(37,99,235,0.12),inset_0_1px_0_#fff] transition hover:bg-white"
    : "inline-flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark";
  const dangerBtn = glass
    ? "inline-flex h-11 items-center justify-center rounded-full border border-red-200 bg-white/80 px-5 text-[14.5px] font-bold text-red-600 transition hover:bg-red-50"
    : "inline-flex items-center rounded-xl px-4 py-2 text-sm font-medium text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 dark:text-red-300 dark:ring-red-400/30 dark:hover:bg-red-500/10";

  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      await withdrawConsent();
      logout(); // signs out and leaves; the agreement is shown again at the next sign-in
    } catch (e) {
      setError(authErrorMessage(e, "Couldn’t withdraw your consent. Please try again."));
      setBusy(false);
    }
  }

  const body = (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="consent-panel-title" className={`text-[18px] font-bold tracking-tight ${strong}`}>
          Agreement &amp; consent
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/30">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Accepted
        </span>
      </div>
      <p className={`mt-1.5 max-w-[640px] text-[14px] leading-relaxed ${soft}`}>
        You accepted the {AGREEMENT_TITLE} for your organisation. You can read it again or withdraw your consent at any time.
      </p>

      <dl className={`mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 ${strong}`}>
        <Detail label="Organisation" muted={muted}>{consent.organisationName ?? "—"}</Detail>
        <Detail label="Designation" muted={muted}>{consent.designation ?? "—"}</Detail>
        <Detail label="Accepted on" muted={muted}>{fmt(consent.acceptedAt)}</Detail>
        <Detail label="Agreement version" muted={muted}>{consent.version}</Detail>
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setViewOpen(true)} className={secondaryBtn}>
          <FileText className="h-4 w-4" aria-hidden="true" />
          View agreement
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setWithdrawOpen(true);
          }}
          className={dangerBtn}
        >
          Withdraw consent
        </button>
      </div>

      <Modal
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        title={AGREEMENT_TITLE}
        subtitle={`Version ${consent.version} · accepted ${fmt(consent.acceptedAt)}`}
        width="max-w-3xl"
        footer={
          <button type="button" onClick={() => setViewOpen(false)} className={secondaryBtn}>
            Close
          </button>
        }
      >
        <AgreementText />
      </Modal>

      <Modal
        open={withdrawOpen}
        onClose={() => (busy ? undefined : setWithdrawOpen(false))}
        title="Withdraw your consent?"
        subtitle="You’ll be signed out right away."
        width="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setWithdrawOpen(false)}
              disabled={busy}
              className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink disabled:opacity-60 dark:text-ink-dark-muted dark:hover:text-ink-dark"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={withdraw}
              disabled={busy}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-60"
            >
              {busy ? "Withdrawing…" : "Withdraw & sign out"}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-[14.5px] leading-relaxed text-ink-muted dark:text-ink-dark-muted">
          <p>
            Without your consent you can’t use Hi &amp; Hello. The agreement will be shown again the next time you sign in, and
            you’ll need to accept it again to continue.
          </p>
          <p>We keep a record that you withdrew your consent. To ask for your data to be exported or deleted, email support@intimeinc.co.in.</p>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-600 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}
        </div>
      </Modal>
    </>
  );

  return glass ? (
    <section
      aria-labelledby="consent-panel-title"
      className="rounded-[28px] border border-white/90 bg-white/65 p-6 shadow-[0_24px_60px_-28px_rgba(37,99,235,0.4),inset_0_1px_0_#fff] backdrop-blur-2xl sm:p-8"
    >
      {body}
    </section>
  ) : (
    <section aria-labelledby="consent-panel-title" className="mt-8 max-w-2xl border-t border-black/5 pt-6 dark:border-white/10">
      {body}
    </section>
  );
}
