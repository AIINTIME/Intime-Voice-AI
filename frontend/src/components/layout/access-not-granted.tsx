"use client";

import Link from "next/link";
import { ShieldOff } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { useAuth } from "@/lib/auth/auth-context";
import { COMING_SOON_PATH, isAdmin, isTestAdmin } from "@/lib/auth/roles";

/** Shown inside the app when a signed-in person opens a page they have not been given access to (a User), or that the platform
 *  has not switched on for their company (an Admin too), or that a test account never gets at all. They can still use every
 *  page they were given: the link goes to the first one. */
export function AccessNotGranted({ homeHref }: { homeHref?: string | null }) {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const testAccount = isTestAdmin(user);
  const canGoHome = !!homeHref && homeHref !== COMING_SOON_PATH;
  return (
    <>
      <TopBar
        title={testAccount ? "Not available" : "Access not granted"}
        subtitle={testAccount ? "This section is not available on a test account" : admin ? "This page is not enabled for your organization" : "Your Admin has not given you access to this page"}
        icon={<ShieldOff size={22} strokeWidth={2} />}
      />
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div role="alert" className="max-w-md text-center">
          <p className="text-lg font-semibold text-ink">{testAccount ? "Not available for a test account" : "Access not granted"}</p>
          <p className="mt-2 text-sm text-ink-muted">
            {testAccount
              ? "This feature is not available on a test account."
              : admin
                ? "This page is not enabled for your organization. Please contact support to have it switched on."
                : "You do not have access to this page. Ask your organization\u2019s Admin to give you access."}
          </p>
          {canGoHome && (
            <Link
              href={homeHref as string}
              className="mt-5 inline-flex rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-5 py-2 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(16,45,31,0.25)] transition hover:brightness-110"
            >
              Go to a page you can open
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
