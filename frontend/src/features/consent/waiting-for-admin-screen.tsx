"use client";

import Image from "next/image";
import { LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { LoginBackdrop } from "@/app/login/login-backdrop";

/**
 * Shown instead of the app to a User of a company whose Admin has not accepted the business-user agreement (never accepted it,
 * withdrew it, or a newer version is out). A User never signs the agreement: the Admin does, for the organisation. Until an
 * Admin accepts it again the server refuses every request of this person, so nothing behind this screen is loaded.
 */
export function WaitingForAdminScreen() {
  const { user, logout, reload } = useAuth();
  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden px-4 py-10 font-sans">
      <div className="aurora" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <LoginBackdrop />
      <section
        role="alert"
        aria-labelledby="waiting-title"
        className="relative z-10 w-full max-w-[560px] rounded-[28px] border border-white/90 bg-white/65 px-6 py-9 text-center shadow-[0_24px_60px_-28px_rgba(41,123,85,0.4),inset_0_1px_0_#fff] backdrop-blur-2xl sm:px-10"
      >
        <div className="relative mx-auto h-11 w-[160px]">
          <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="160px" className="object-contain" priority />
        </div>
        <ShieldAlert className="mx-auto mt-6 h-9 w-9 text-[#1b4d35]" aria-hidden="true" />
        <h1 id="waiting-title" className="mt-3 text-[26px] font-medium leading-tight tracking-tight text-[#101010]">
          Waiting for your Admin
        </h1>
        <p className="mx-auto mt-3 max-w-[440px] text-[15.5px] leading-snug text-slate-500">
          {user?.tenant?.name ? <strong className="font-semibold text-[#101010]">{user.tenant.name}</strong> : "Your organization"}&apos;s Admin has not
          accepted the agreement. Ask your Admin to accept it. You can use the app again as soon as they do.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reload}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#cfe8dc] bg-white/80 px-6 text-[14.5px] font-semibold text-[#1b4d35] transition hover:bg-white"
          >
            <RefreshCw className="h-[17px] w-[17px]" aria-hidden="true" />
            Check again
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-6 text-[14.5px] font-bold text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] transition hover:brightness-110"
          >
            <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
            Log out
          </button>
        </div>
      </section>
    </main>
  );
}
