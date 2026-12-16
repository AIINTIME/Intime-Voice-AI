"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AccessNotGranted } from "@/components/layout/access-not-granted";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPath, homePathFor, isPathLockedForTestAdmin } from "@/lib/auth/roles";

/** Inside the app shell: shows the page, or "Access not granted" when this person has no access to the sub-page that owns
 *  this address (the sidebar and the top bar stay, so they can go straight to a page they may open). Also the safety net
 *  for a test_admin account that reaches a locked page directly (a typed address, a bookmark): the menus never hide it
 *  for them, they only pop up the same message on click, so this still has to catch it here. */
export function PageGuard({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (!canOpenPath(user, pathname)) return <AccessNotGranted homeHref={homePathFor(user)} />;
  if (isPathLockedForTestAdmin(user, pathname)) return <AccessNotGranted homeHref={homePathFor(user)} />;
  return <>{children}</>;
}
