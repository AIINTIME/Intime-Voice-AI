"use client";

import { siteHref } from "@/lib/hosts";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Eye, EyeOff, FileText, Lock, Mail, ShieldCheck, User, X } from "lucide-react";
import { authErrorMessage, registerCompany, type RegisterResult } from "@/lib/auth/api";
import { useAuth } from "@/lib/auth/auth-context";
import { homePathFor } from "@/lib/auth/roles";
import { LoginBackdrop } from "./login-backdrop";
import { LoginIllustration } from "./login-illustration";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// A GSTIN: 15 characters (state code, PAN, entity, Z, check character). Format only; the server checks it again.
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const inputCls =
  "w-full rounded-[14px] border border-transparent bg-white/80 py-[13px] pl-12 pr-4 text-[15px] text-[#0f1f45] " +
  "placeholder:text-slate-400 shadow-[0_1px_2px_rgba(30,100,65,0.06),inset_0_1px_0_#fff] outline-none transition " +
  "focus:border-[#7cbf9a] focus:bg-white focus:ring-4 focus:ring-[#1f8a55]/10";

function Field({ label, htmlFor, aside, children }: { label: string; htmlFor: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor={htmlFor} className="text-[14px] font-bold text-[#0f1f45]">
          {label}
        </label>
        {aside}
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Where to go after signing in: the page they were sent here from (`?next=`), if it is one of ours. */
function destination(): string {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

/** The login and sign-up screen. `/login` and `/signup` render it in the matching mode, so each has its own page
 *  and address; the link at the bottom swaps between them (keeping `?next=`).
 *  Sign-up is for a COMPANY: it creates the company and its first account, an Admin, with NO password. The company
 *  then waits "on verification": the Super Admin activates it and shares a password, so sign-up ends on a confirmation,
 *  not in the app. */
export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const { status, user, login } = useAuth();
  const [done, setDone] = useState<RegisterResult | null>(null);
  const [tenant, setTenant] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [gstin, setGstin] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Until the page's scripts are running, a submit would be a plain browser form post (password in the URL).
  // So the button stays disabled until then, and the form is a POST as a second safeguard.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);


  // Already signed in (e.g. clicked "Log in" on the landing page again): straight to the app.
  useEffect(() => {
    if (status === "authenticated") router.replace(homePathFor(user, destination()));
  }, [status, user, router]);

  const signup = mode === "signup";

  function switchMode() {
    router.push(`${signup ? "/login" : "/signup"}${window.location.search}`);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tenant.trim()) {
      setError(signup ? "Enter your company name." : "Enter your tenant name.");
      return;
    }
    if (signup && !name.trim()) {
      setError("Enter your name.");
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (signup) {
      const cleaned = gstin.replace(/\s+/g, "").toUpperCase();
      if (cleaned && !GSTIN_RE.test(cleaned)) {
        setError("Enter a valid 15-character GSTIN, or leave it empty.");
        return;
      }
    } else if (!password) {
      setError("Enter your password.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (signup) {
        setDone(await registerCompany(tenant.trim(), name.trim(), email.trim(), gstin));
        setSubmitting(false);
        return;
      }
      const me = await login(tenant.trim(), email.trim(), password, remember);
      router.replace(homePathFor(me, destination()));
    } catch (err) {
      setError(authErrorMessage(err));
      setSubmitting(false);
    }
  }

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
        {/* close: back to the landing page */}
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

          {done ? (
            <div role="status" className="py-6">
              <ShieldCheck className="h-10 w-10 text-[#1c7a4b]" aria-hidden="true" />
              <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-tight text-[#0b1739] sm:text-[30px]">Thank you for registering</h1>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-500">
                We have registered <strong className="font-bold text-[#0b1739]">{done.company}</strong>. {done.message}
              </p>
              <Link
                href={`/login${typeof window !== "undefined" ? window.location.search : ""}`}
                className="mt-7 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1d7a4e] to-[#125a38] text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(18,90,56,0.26)] transition hover:brightness-110"
              >
                Back to log in
                <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
              </Link>
            </div>
          ) : (
          <>
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-[#0b1739] sm:text-[34px]">
            {signup ? "Register your company" : "Welcome back"} <span aria-hidden="true">👋</span>
          </h1>
          <p className="mt-1.5 text-[15px] text-slate-500">
            {signup ? "You become the Admin. We verify your company, then share your login details." : "Log in to your Hi & Hello account."}
          </p>

          <form method="post" onSubmit={handleSubmit} noValidate className="mt-6 space-y-4 sm:mt-8">
            <Field label={signup ? "Company name" : "Tenant"} htmlFor="tenant">
              <Building2 className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="tenant"
                name="tenant"
                type="text"
                autoComplete="organization"
                placeholder={signup ? "Your company's registered name" : "Your company name"}
                value={tenant}
                onChange={(e) => setTenant(e.target.value)}
                className={inputCls}
              />
            </Field>

            {signup && (
              <Field label="Your name" htmlFor="name">
                <User className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Your full name (you will be the Admin)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                />
              </Field>
            )}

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

            {signup && (
              <Field label="GSTIN (optional)" htmlFor="gstin">
                <FileText className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="gstin"
                  name="gstin"
                  type="text"
                  autoComplete="off"
                  maxLength={20}
                  placeholder="22AAAAA0000A1Z5"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className={`${inputCls} uppercase placeholder:normal-case`}
                />
              </Field>
            )}

            {!signup && (
            <Field
              label="Password"
              htmlFor="password"
              aside={
                <Link href="/forgot-password" className="py-2 text-[13px] font-bold text-[#1b6f45] transition hover:text-[#14573a] sm:py-0">
                  Forgot password?
                </Link>
              }
            >
              <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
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
            )}

            {!signup && (
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[14px] text-[#1b2a4e] sm:min-h-0">
                <input
                  type="checkbox"
                  name="remember"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-[18px] w-[18px] rounded-[5px] border-slate-300 accent-[#25905a]"
                />
                Keep me signed in
              </label>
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
              {submitting ? (signup ? "Registering…" : "Logging in…") : signup ? "Register company" : "Log in"}
              {!submitting && <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />}
            </button>
          </form>

          <p className="mt-6 text-center text-[14.5px] text-slate-500">
            {signup ? "Already registered?" : "New company?"}{" "}
            <button
              type="button"
              onClick={switchMode}
              className="min-h-10 px-1 font-bold text-[#1b6f45] transition hover:text-[#14573a] sm:min-h-0 sm:px-0"
            >
              {signup ? "Log in" : "Sign up"}
            </button>
          </p>
          </>
          )}
        </section>
      </div>
    </main>
  );
}
