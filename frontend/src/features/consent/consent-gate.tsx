"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { ConsentScreen } from "./consent-screen";

/** True when a signed-in person still has to accept the business-user agreement (never accepted it, withdrew it, or
 *  a newer version is out). False while consent isn't set up on the backend yet (`enabled: false`), so an
 *  un-migrated database never locks anyone out. */
export function needsConsent(user: { consent?: { enabled: boolean; accepted: boolean } | null } | null | undefined): boolean {
  return !!user?.consent && user.consent.enabled && !user.consent.accepted;
}

/**
 * Keeps the page behind the agreement: while it is still to be accepted, the agreement is shown *instead of* the page
 * (so nothing behind it renders or loads); once accepted, the page appears. Use inside something that has already
 * checked the person is signed in.
 */
export function ConsentGate({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === "authenticated" && needsConsent(user)) return <ConsentScreen />;
  return <>{children}</>;
}
