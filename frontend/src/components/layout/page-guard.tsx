"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AccessNotGranted } from "@/components/layout/access-not-granted";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPath, homePathFor, isPathLockedForTestAdmin, isTestAdmin } from "@/lib/auth/roles";

/** Inside the app shell: shows the page, or "Access not granted" when this person has no access to the sub-page that owns
 *  this address (the sidebar and the top bar stay, so they can go straight to a page they may open).
 *
 *  A test_admin account takes a completely separate path here: its five pages are fixed by the role, so whether one
 *  opens is decided purely by isPathLockedForTestAdmin, never by canOpenPath/homePathFor — those read the backend's
 *  per-user access record, which this account may not have (or may have incompletely) on file. This is also the
 *  safety net for a locked page reached directly (a typed address, a bookmark): the menus never hide it, they only
 *  pop up the same message on click, so this still has to catch it here. */
export function PageGuard({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (isTestAdmin(user)) {
    if (isPathLockedForTestAdmin(user, pathname)) return <AccessNotGranted homeHref="/dashboard" />;
    return <>{children}</>;
  }
  if (!canOpenPath(user, pathname)) return <AccessNotGranted homeHref={homePathFor(user)} />;
  return <>{children}</>;
}
