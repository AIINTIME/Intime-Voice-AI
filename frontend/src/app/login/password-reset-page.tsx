"use client";

import { siteHref } from "@/lib/hosts";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, X } from "lucide-react";
import { authErrorMessage, forgotPassword, resetPassword } from "@/lib/auth/api";
import { homePathFor } from "@/lib/auth/roles";
import { LoginBackdrop } from "./login-backdrop";
import { LoginIllustration } from "./login-illustration";

// Mirrors backend/app/services/auth.py::MIN_PASSWORD_LENGTH — client-side convenience only, the
// server re-checks and is the real authority.
const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const inputCls =
  "w-full rounded-[14px] border border-transparent bg-white/80 py-[13px] pl-12 pr-4 text-[15px] text-[#0f1f45] " +
  "placeholder:text-slate-400 shadow-[0_1px_2px_rgba(30,100,65,0.06),inset_0_1px_0_#fff] outline-none transition " +
  "focus:border-[#7cbf9a] focus:bg-white focus:ring-4 focus:ring-[#1f8a55]/10";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-[14px] font-bold text-[#0f1f45]">
        {label}
      </label>
      <div className="relative">{children}</div>
    </div>
  );
}

/** The two password-reset screens, "forgot" (email entry) and "reset" (new password, reached via the emailed link's
 *  `?token=`). Same visual shell as AuthPage (login/auth-page.tsx), kept as a separate component because the forms
 *  are simpler and the two don't share login/signup's tenant+role fields. `token` is read server-side by
 *  reset-password/page.tsx (the `searchParams` page prop) and passed down, so there is no flash of the wrong
 *  screen while the client reads it and no client-only state to hydrate. */
export function PasswordResetPage({ mode, token = null }: { mode: "forgot" | "reset"; token?: string | null }) {
  const reset = mode === "reset";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  // Until the page's scripts are running, a submit would be a plain browser form post (password in the URL).
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!reset) {
      if (!EMAIL_RE.test(email.trim())) {
        setError("Enter a valid email address.");
        return;
      }
      setSubmitting(true);
      try {
        const res = await forgotPassword(email.trim());
        setSentMessage(res.message);
      } catch (err) {
        setError(authErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!token) {
      setError("This reset link is invalid. Please request a new one.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    setSubmitting(true);
    try {
      const me = await resetPassword(token, password);
      // A full page load, not a client-side route change: lets AuthProvider mount fresh and pick up the
      // session just saved, exactly like logout()'s own hard navigation does for the opposite transition.
      window.location.assign(homePathFor(me, "/dashboard"));
    } catch (err) {
      setError(authErrorMessage(err));
      setSubmitting(false);
    }
  }

  const missingToken = reset && !token;

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[linear-gradient(135deg,#f6fbf8_0%,#e9f4ee_35%,#d9ebe1_65%,#f1f8f4_100%)] px-3 py-4 font-sans xs:px-4 sm:py-10">
      <div className="aurora aurora-green" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <LoginBackdrop />

      <div className="relative z-10 grid w-full max-w-[920px] overflow-hidden rounded-[36px] border border-white/90 bg-white/45 shadow-[0_30px_80px_-24px_rgba(30,100,65,0.26),0_8px_24px_rgba(30,100,65,0.06),inset_0_1px_0_#fff] backdrop-blur-2xl md:grid-cols-[45%_55%]">
        <Link
          href={siteHref("/")}
          aria-label="Close and go back to the home page"
          title="Back to home"
          className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white bg-white/80 text-slate-500 shadow-[0_4px_14px_rgba(30,100,65,0.12),inset_0_1px_0_#fff] transition hover:bg-white hover:text-[#0b1739] focus-visible:outline-2 focus-visible:outline-[#1f8a55]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </Link>

        {/* brand panel */}
        <section className="relative hidden flex-col bg-gradient-to-b from-[#f1f8f4]/80 to-[#e1efe7]/55 px-[50px] pb-8 pt-[42px] md:flex">
          <Link href={siteHref("/")} aria-label="Hi & Hello home" className="relative block h-12 w-[170px] shrink-0">
            <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="170px" className="object-contain object-left" priority />
          </Link>

          <div className="mt-9">
            <h2 className="text-[34px] font-extrabold leading-[1.1] tracking-tight text-[#0b1739]">
              Your AI-Powered
              <br />
              <span className="text-[#1c7a4b]">Interaction OS</span>
            </h2>
            <p className="mt-4 max-w-[300px] text-[15px] leading-relaxed text-slate-500">
              Build voice agents that answer, qualify and book — handling every call, any time of day.
            </p>
          </div>

          <div className="mt-6 flex flex-1 items-center">
            <LoginIllustration />
          </div>
        </section>

        {/* form panel */}
        <section className="flex min-w-0 flex-col justify-center bg-white/55 px-5 py-8 xs:px-7 sm:px-[46px] sm:py-10 md:py-[50px]">
          <Link href={siteHref("/")} aria-label="Hi & Hello home" className="relative mb-6 block h-11 w-[150px] md:hidden">
            <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="150px" className="object-contain object-left" priority />
          </Link>

          {sentMessage ? (
            <div role="status" className="py-6">
              <ShieldCheck className="h-10 w-10 text-[#1c7a4b]" aria-hidden="true" />
              <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-tight text-[#0b1739] sm:text-[30px]">Check your email</h1>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-500">{sentMessage}</p>
              <Link
                href="/login"
                className="mt-7 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1d7a4e] to-[#125a38] text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(18,90,56,0.26)] transition hover:brightness-110"
              >
                Back to log in
                <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
              </Link>
            </div>
          ) : missingToken ? (
            <div role="alert" className="py-6">
              <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-[#0b1739] sm:text-[30px]">Link invalid</h1>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-500">
                This password reset link is invalid or has expired. Request a new one to continue.
              </p>
              <Link
                href="/forgot-password"
                className="mt-7 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1d7a4e] to-[#125a38] text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(18,90,56,0.26)] transition hover:brightness-110"
              >
                Request a new link
                <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
              </Link>
              <p className="mt-6 text-center text-[14.5px] text-slate-500">
                <Link href="/login" className="inline-flex min-h-10 items-center px-1 font-bold text-[#1b6f45] transition hover:text-[#14573a] sm:min-h-0 sm:px-0">
                  Back to log in
                </Link>
              </p>
            </div>
          ) : (
            <>
              <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-[#0b1739] sm:text-[34px]">
                {reset ? "Set a new password" : "Forgot your password?"}
              </h1>
              <p className="mt-1.5 text-[15px] text-slate-500">
                {reset
                  ? "Choose a new password for your Hi & Hello account."
                  : "Enter the email on your account and we'll send you a link to reset it."}
              </p>

              <form method="post" onSubmit={handleSubmit} noValidate className="mt-6 space-y-4 sm:mt-8">
                {reset ? (
                  <>
                    <Field label="New password" htmlFor="password">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputCls} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg sm:right-3 sm:h-8 sm:w-8 text-slate-400 transition hover:text-slate-600"
                      >
                        {showPassword ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
                      </button>
                    </Field>

                    <Field label="Confirm new password" htmlFor="confirmPassword">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                      <input
                        id="confirmPassword"
                        name="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Re-enter your new password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                  </>
                ) : (
                  <Field label="Email" htmlFor="email">
                    <Mail className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input
                      id="email"
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                )}

                {error && (
                  <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-600">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || !ready}
                  className="flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1d7a4e] to-[#125a38] text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(18,90,56,0.26)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {submitting ? (reset ? "Resetting…" : "Sending…") : reset ? "Reset password" : "Send reset link"}
                  {!submitting && <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />}
                </button>
              </form>

              <p className="mt-6 text-center text-[14.5px] text-slate-500">
                <Link href="/login" className="inline-flex min-h-10 items-center px-1 font-bold text-[#1b6f45] transition hover:text-[#14573a] sm:min-h-0 sm:px-0">
                  Back to log in
                </Link>
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
