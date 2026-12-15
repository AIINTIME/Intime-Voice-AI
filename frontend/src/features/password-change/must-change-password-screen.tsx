"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { ArrowRight, Eye, EyeOff, LogOut, ShieldCheck } from "lucide-react";
import { LoginBackdrop } from "@/app/login/login-backdrop";
import { authErrorMessage, changePassword } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";

const MIN_PASSWORD_LENGTH = 8;

const inputCls =
  "w-full rounded-[14px] border border-[#cfe8dc] bg-white/80 px-4 py-[11px] text-[15px] text-[#10251b] " +
  "placeholder:text-slate-400 shadow-[0_1px_2px_rgba(41,123,85,0.06),inset_0_1px_0_#fff] outline-none transition " +
  "focus:border-[#3cbc7f] focus:bg-white focus:ring-4 focus:ring-[#297b55]/10";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13.5px] font-bold text-[#10251b]">
        {label}
      </label>
      <div className="relative">{children}</div>
    </div>
  );
}

function PasswordInput({
  id,
  autoComplete,
  value,
  onChange,
}: {
  id: string;
  autoComplete: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <>
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} pr-12`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:text-slate-600"
      >
        {show ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
      </button>
    </>
  );
}

/**
 * Shown in place of the app, right after an Admin's first login: the Super Admin assigned that password over
 * email, so it has to be replaced with one only this person knows before they can continue. Nothing behind it
 * is rendered. There is no skip — only "change it" or "sign out and come back later".
 */
export function MustChangePasswordScreen() {
  const { user, setUser, logout } = useAuth();
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  if (!user) return null;

  const canSubmit = currentPw.length > 0 && newPw.length >= MIN_PASSWORD_LENGTH && newPw === confirmPw && !submitting;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (currentPw.length === 0) {
      setError("Enter the password you were sent.");
      return;
    }
    if (newPw.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPw !== confirmPw) {
      setError("The new passwords don't match.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // The gate sees mustChangePassword turn false and lets the person through to the app.
      setUser(await changePassword(currentPw, newPw));
    } catch (err) {
      setError(authErrorMessage(err, "Couldn't change your password. Please try again."));
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden px-4 py-10 font-sans">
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
        aria-labelledby="mcp-title"
        className="relative z-10 flex w-full max-w-[460px] flex-col rounded-[32px] border border-white/90 bg-white/70 px-7 py-8 shadow-[0_30px_80px_-20px_rgba(41,123,85,0.35),0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] outline-none backdrop-blur-2xl sm:px-10 sm:py-10"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="relative h-11 w-[160px]">
            <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="160px" className="object-contain object-left" priority />
          </div>
          <p className="inline-flex items-center gap-2 rounded-full border border-white bg-white/80 px-3.5 py-1.5 text-[12.5px] font-semibold text-[#215e42] shadow-[0_4px_14px_rgba(41,123,85,0.1)]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Required to continue
          </p>
        </div>

        <h1 id="mcp-title" className="mt-5 text-[25px] font-extrabold leading-[1.15] tracking-tight text-[#0c1c15]">
          Choose your password
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-slate-500">
          You&rsquo;re signing in with the password you were emailed. Set one only you know before continuing to {user.email}&rsquo;s account.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
          <Field label="Password you were sent" htmlFor="mcp-current">
            <PasswordInput id="mcp-current" autoComplete="current-password" value={currentPw} onChange={setCurrentPw} />
          </Field>
          <Field label="New password" htmlFor="mcp-new">
            <PasswordInput id="mcp-new" autoComplete="new-password" value={newPw} onChange={setNewPw} />
          </Field>
          <Field label="Confirm new password" htmlFor="mcp-confirm">
            <PasswordInput id="mcp-confirm" autoComplete="new-password" value={confirmPw} onChange={setConfirmPw} />
          </Field>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-600">
              {error}
            </p>
          )}

          <div className="mt-2 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={logout}
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[14.5px] font-semibold text-slate-500 transition hover:text-[#0c1c15] disabled:opacity-60"
            >
              <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
              Sign out
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-8 text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none disabled:hover:brightness-100"
            >
              {submitting ? "Saving…" : "Set password"}
              {!submitting && <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
