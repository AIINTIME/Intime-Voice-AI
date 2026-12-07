"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PageLoader } from "@/components/ui/loader";
import { ConsentGate } from "@/features/consent/consent-gate";
import { PasswordChangeGate } from "@/features/password-change/password-change-gate";
import { useAuth } from "@/lib/auth/auth-context";
import { COMING_SOON_PATH, canOpenPath, canUseApp } from "@/lib/auth/roles";

/** Keeps the app pages behind login: signed-out visitors go to /login and come back here afterwards.
 *  A signed-in person who has been given nothing yet goes to the "Access not granted" screen (Settings stays open: Profile is
 *  always on). Anyone else gets in, and a page they were not given is answered inside the app (see PageGuard).
 *  Once in, an Admin on their first login must set their own password before any page is shown (see
 *  features/password-change), then the business-user agreement has to be accepted (see features/consent). */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, user, reload } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${next}`);
    }
  }, [status, pathname, router]);

  const allowed = status === "authenticated" && (canUseApp(user) || canOpenPath(user, pathname));

  useEffect(() => {
    if (status === "authenticated" && !(canUseApp(user) || canOpenPath(user, pathname))) router.replace(COMING_SOON_PATH);
  }, [status, user, pathname, router]);

  if (allowed)
    return (
      <PasswordChangeGate>
        <ConsentGate>{children}</ConsentGate>
      </PasswordChangeGate>
    );

  if (status === "unavailable") {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-base font-semibold text-ink">Can&apos;t reach the server</p>
        <p className="max-w-sm text-sm text-ink-muted">
          Your session is still saved. Check your connection and try again.
        </p>
        <button
          type="button"
          onClick={reload}
          className="rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-5 py-2 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(16,45,31,0.25)] transition hover:brightness-110"
        >
          Try again
        </button>
      </div>
    );
  }

  // loading, or unauthenticated while the redirect happens
  return (
    <div className="flex h-screen w-screen items-center justify-center">
      <PageLoader />
    </div>
  );
}
