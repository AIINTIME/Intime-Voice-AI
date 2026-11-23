"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PageLoader } from "@/components/ui/loader";
import { ConsentGate } from "@/features/consent/consent-gate";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPath, homePathFor } from "@/lib/auth/roles";

/** Keeps the app pages behind login: signed-out visitors go to /login and come back here afterwards.
 *  A signed-in person is only let into the pages their Admin switched on (an Admin: all of them); a page they may not open
 *  sends them to the first one they may, and a User with no pages yet to the coming-soon page.
 *  Once in, the business-user agreement has to be accepted before any page is shown (see features/consent). */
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

  const allowed = status === "authenticated" && canOpenPath(user, pathname);

  useEffect(() => {
    if (status === "authenticated" && !canOpenPath(user, pathname)) router.replace(homePathFor(user));
  }, [status, user, pathname, router]);

  if (allowed) return <ConsentGate>{children}</ConsentGate>;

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
