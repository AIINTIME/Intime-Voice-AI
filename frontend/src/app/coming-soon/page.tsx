"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Settings, ShieldOff } from "lucide-react";
import { PageLoader } from "@/components/ui/loader";
import { ConsentGate } from "@/features/consent/consent-gate";
import { ConsentPanel } from "@/features/consent/consent-panel";
import { useAuth } from "@/lib/auth/auth-context";
import { COMING_SOON_PATH, homePathFor, isAdmin, settingsOpen } from "@/lib/auth/roles";
import { LoginBackdrop } from "../login/login-backdrop";
import { ProfileCard } from "./profile-card";

/**
 * "Access not granted": where a person lands after signing in while they have no page to open (see lib/auth/roles.ts).
 * A User: their Admin has not given them access yet. An Admin: the platform has not switched any page on for the company.
 * They see their profile and the agreement, and, if the company has the Settings page, can still update their profile and
 * change their password there. The route keeps its old name because the website and the host list refer to it.
 */
export default function AccessNotGrantedPage() {
  const router = useRouter();
  const { status, user, logout } = useAuth();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    else if (status === "authenticated" && homePathFor(user) !== COMING_SOON_PATH) router.replace(homePathFor(user));
  }, [status, user, router]);

  if (status !== "authenticated" || !user || homePathFor(user) !== COMING_SOON_PATH) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  return (
    <ConsentGate>
      <main className="relative min-h-screen w-full overflow-hidden px-4 pb-16 pt-6 font-sans sm:px-6">
        <div className="aurora" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <LoginBackdrop />

        <div className="relative z-10 mx-auto w-full max-w-[1040px]">
          <header className="flex items-center justify-between gap-4">
            <div className="relative h-11 w-[160px]">
              <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="160px" className="object-contain object-left" priority />
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-6 text-[14.5px] font-bold text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] transition hover:brightness-110"
            >
              <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
              Log out
            </button>
          </header>

          <section
            role="alert"
            aria-labelledby="access-title"
            className="mt-6 rounded-[28px] border border-white/90 bg-white/65 px-6 py-8 text-center shadow-[0_24px_60px_-28px_rgba(41,123,85,0.4),inset_0_1px_0_#fff] backdrop-blur-2xl sm:px-10"
          >
            <ShieldOff className="mx-auto h-9 w-9 text-[#1b4d35]" aria-hidden="true" />
            <h1 id="access-title" className="mt-3 text-[26px] font-medium leading-tight tracking-tight text-[#101010] sm:text-[32px]">
              Access not granted
            </h1>
            <p className="mx-auto mt-3 max-w-[560px] text-[16px] leading-snug text-slate-500">
              {isAdmin(user)
                ? "No pages have been switched on for your organization yet. Please contact support to have them enabled."
                : "Your organization\u2019s Admin has not given you access to any page yet. Ask your Admin to give you access."}
              {settingsOpen(user) && " You can still update your profile and change your password."}
            </p>
            {settingsOpen(user) && (
              <Link
                href="/settings"
                className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#cfe8dc] bg-white/80 px-6 text-[14.5px] font-semibold text-[#1b4d35] transition hover:bg-white"
              >
                <Settings className="h-[17px] w-[17px]" aria-hidden="true" />
                Profile and password
              </Link>
            )}
          </section>

          <div className="mt-6">
            <ProfileCard user={user} />
          </div>

          <div className="mt-6">
            <ConsentPanel variant="glass" />
          </div>
        </div>
      </main>
    </ConsentGate>
  );
}
