"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PageLoader } from "@/components/ui/loader";
import { useAuth } from "@/lib/auth/auth-context";
import { homePathFor, isSuperAdmin } from "@/lib/auth/roles";

/** Keeps the Super Admin dashboard for Super Admin accounts only. Signed-out visitors go to /login; Admin accounts go to
 *  their dashboard and User accounts to the coming-soon page. It sits next to (not inside) the tenant app's AuthGate.
 *  Unlike the tenant app it does not ask for the business-user agreement: Super Admins operate the platform and do not
 *  sign it on behalf of an organisation. */
export function SuperAdminGate({ children }: { children: ReactNode }) {
  const { status, user, reload } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    else if (status === "authenticated" && !isSuperAdmin(user)) router.replace(homePathFor(user));
  }, [status, user, router]);

  if (status === "authenticated" && isSuperAdmin(user)) return <>{children}</>;

  if (status === "unavailable") {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-base font-semibold text-ink">Can&apos;t reach the server</p>
        <p className="max-w-sm text-sm text-ink-muted">Your session is still saved. Check your connection and try again.</p>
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

  // loading, or a redirect in progress
  return (
    <div className="flex h-screen w-screen items-center justify-center">
      <PageLoader />
    </div>
  );
}
