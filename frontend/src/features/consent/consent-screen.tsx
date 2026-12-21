"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, ChevronDown, LogOut, ShieldCheck } from "lucide-react";
import { LoginBackdrop } from "@/app/login/login-backdrop";
import { acceptConsent, authErrorMessage } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import { AgreementClauses, AgreementDeclaration, AgreementIntro } from "./agreement-content";

// Same look as the sign-in form's inputs, without the icon gutter.
const inputCls =
  "w-full rounded-[14px] border border-[#cfe8dc] bg-white/80 px-4 py-[11px] text-[15px] text-[#10251b] " +
  "placeholder:text-slate-400 shadow-[0_1px_2px_rgba(41,123,85,0.06),inset_0_1px_0_#fff] outline-none transition " +
  "focus:border-[#3cbc7f] focus:bg-white focus:ring-4 focus:ring-[#297b55]/10";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13.5px] font-bold text-[#10251b]">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * The "Corporate / Business User Consent & Declaration", shown in place of the app until it has been accepted: right
 * after signing in, and again after a withdrawal. Nothing behind it is rendered, so the app can't be used (or even
 * loaded) without agreeing. Accepting needs the box ticked plus the organisation and the person's designation;
 * declining signs out.
 */
export function ConsentScreen() {
  const { user, setUser, logout } = useAuth();
  const [organisation, setOrganisation] = useState(user?.consent?.organisationName ?? user?.tenant?.name ?? "");
  const [designation, setDesignation] = useState(user?.consent?.designation ?? "");
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [atEnd, setAtEnd] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Move focus into the dialog so keyboard and screen-reader users start here.
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  // Tall screens may show the whole agreement without scrolling.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollHeight - el.clientHeight < 8) setAtEnd(true);
  }, []);

  if (!user) return null;

  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const filled = organisation.trim().length >= 2 && designation.trim().length >= 2;
  const canSubmit = agree && filled && !submitting;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      // The gate sees the new state and lets the person through to the page they were heading to.
      setUser(await acceptConsent(organisation.trim(), designation.trim()));
    } catch (err) {
      setError(authErrorMessage(err, "Couldn’t save your consent. Please try again."));
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen w-full justify-center overflow-x-hidden px-4 py-6 font-sans sm:items-center sm:py-12">
      <div className="aurora" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <LoginBackdrop />

      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-title"
        aria-describedby="consent-lead"
        className="relative z-10 flex w-full max-w-[880px] flex-col rounded-[32px] lg:max-w-[1140px] border border-white/90 bg-white/70 shadow-[0_30px_80px_-20px_rgba(41,123,85,0.35),0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] outline-none backdrop-blur-2xl sm:max-lg:[@media(min-height:700px)]:max-h-[calc(100dvh-6rem)]"
      >
        {/* header */}
        <div className="shrink-0 px-6 pt-6 sm:px-10 sm:pt-8">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="relative h-11 w-[160px]">
              <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="160px" className="object-contain object-left" priority />
            </div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white bg-white/80 px-3.5 py-1.5 text-[12.5px] font-semibold text-[#215e42] shadow-[0_4px_14px_rgba(41,123,85,0.1)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Required to continue
            </p>
          </div>

          <h1 id="consent-title" className="mt-5 text-[26px] font-extrabold leading-[1.15] tracking-tight text-[#0c1c15] sm:text-[32px]">
            Corporate / Business <span className="text-[#27704e]">User Consent &amp; Declaration</span>
          </h1>
          <p id="consent-lead" className="mt-2 max-w-[640px] text-[15px] leading-relaxed text-slate-500 [@media(max-height:800px)]:hidden">
            Please read and accept this agreement to start using Hi &amp; Hello. You can withdraw it at any time from your
            profile.
          </p>
        </div>

        {/* body: the agreement, then the sign-off - side by side from lg up (document left, sign-off right) */}
        <div className="mt-5 flex min-h-0 flex-1 flex-col lg:grid lg:min-h-[clamp(460px,calc(100dvh-20rem),640px)] lg:flex-none lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          {/* the agreement (left) */}
          <div className="relative flex min-h-[140px] flex-1 flex-col lg:min-h-0 lg:flex-none">
            <div
              ref={scrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 8);
              }}
              tabIndex={0}
              role="region"
              aria-label="Agreement text"
              className="min-h-0 max-h-[40vh] flex-1 space-y-5 lg:max-h-none overflow-y-auto border-y border-[#cfe8dc]/80 bg-white/45 px-6 py-6 text-[14.5px] leading-relaxed text-slate-600 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#297b55]/40 sm:px-10 sm:max-lg:[@media(min-height:700px)]:max-h-none lg:absolute lg:inset-0 lg:max-h-none lg:flex-none lg:rounded-bl-[31px] lg:border-b-0 lg:pl-10 lg:pr-8"
            >
              <AgreementIntro />
              <AgreementClauses />
              <AgreementDeclaration />
            </div>
            {!atEnd && (
              <div className="pointer-events-none absolute inset-x-0 bottom-px flex h-16 items-end justify-center bg-gradient-to-t from-white/95 to-transparent pb-2 lg:rounded-bl-[31px]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12.5px] font-semibold text-[#215e42] shadow-[0_4px_14px_rgba(41,123,85,0.18)]">
                  <ChevronDown className="h-3.5 w-3.5 animate-bounce" aria-hidden="true" />
                  Scroll to read all 8 clauses
                </span>
              </div>
            )}
          </div>

          {/* sign off (right) */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="shrink-0 px-6 pb-6 pt-4 sm:px-10 sm:pb-7 lg:flex lg:flex-col lg:justify-center lg:rounded-br-[31px] lg:border-l lg:border-t lg:border-[#cfe8dc]/80 lg:bg-white/40 lg:px-8 lg:py-5"
          >
            <h2 className="mb-3 hidden text-[12.5px] font-bold uppercase tracking-[0.1em] text-[#215e42] lg:block">
              Authorised representative sign-off
            </h2>

            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-1">
              <Field label="Company / organisation name" htmlFor="consent-organisation">
                <input
                  id="consent-organisation"
                  type="text"
                  autoComplete="organization"
                  placeholder="e.g. Acme Pvt Ltd"
                  maxLength={200}
                  value={organisation}
                  onChange={(e) => setOrganisation(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Authorised representative / designation" htmlFor="consent-designation">
                <input
                  id="consent-designation"
                  type="text"
                  autoComplete="organization-title"
                  placeholder="e.g. Director"
                  maxLength={120}
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className={inputCls}
                />
              </Field>
            </div>

            <p className="mt-3 text-[13.5px] text-slate-500">
              Signing as <strong className="font-semibold text-[#10251b]">{user.email}</strong> · {today}
            </p>

            <label
              className={`mt-3 flex cursor-pointer items-start gap-3.5 rounded-2xl border p-3.5 transition ${
                agree ? "border-[#3cbc7f] bg-[#e8f7f0]" : "border-[#cfe8dc] bg-white/70 hover:border-[#83d3ae]"
              }`}
            >
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded-[6px] border-slate-300 accent-[#297b55]"
              />
              <span>
                <span className="block text-[15.5px] font-bold text-[#0c1c15]">I agree and give consent on behalf of the organisation</span>
                <span className="mt-0.5 block text-[13.5px] text-slate-500 [@media(max-height:800px)]:hidden">
                  I’m authorised to do this for the organisation named above, and I’ve read the agreement.
                </span>
              </span>
            </label>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-600">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between lg:flex-col-reverse lg:items-stretch lg:justify-start lg:gap-1">
              <button
                type="button"
                onClick={logout}
                disabled={submitting}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[14.5px] font-semibold text-slate-500 transition hover:text-[#0c1c15] disabled:opacity-60"
              >
                <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
                Decline &amp; sign out
              </button>
              <div className="flex flex-col items-stretch gap-2 sm:items-end lg:items-stretch">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-describedby="consent-hint"
                  className="flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-10 text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none disabled:hover:brightness-100"
                >
                  {submitting ? "Saving…" : "Agree & continue"}
                  {!submitting && <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />}
                </button>
                <p id="consent-hint" aria-live="polite" className="min-h-[18px] text-center text-[12.5px] text-slate-500 sm:text-right lg:text-center">
                  {canSubmit || submitting ? "" : "Tick the box and fill in both fields to continue."}
                </p>
              </div>
            </div>

            <p className="mt-3 text-center text-[12px] text-slate-400 [@media(max-height:800px)]:hidden">
              Agreement version {user.consent?.version ?? ""} · Intime IT Services Private Limited
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}
