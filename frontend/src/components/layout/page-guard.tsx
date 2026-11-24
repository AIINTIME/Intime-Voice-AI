"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AccessNotGranted } from "@/components/layout/access-not-granted";
import { useAuth } from "@/lib/auth/auth-context";
import { canOpenPath, homePathFor } from "@/lib/auth/roles";

/** Inside the app shell: shows the page, or "Access not granted" when this person has no access to the sub-page that owns
 *  this address (the sidebar and the top bar stay, so they can go straight to a page they may open). */
export function PageGuard({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (canOpenPath(user, pathname)) return <>{children}</>;
  return <AccessNotGranted homeHref={homePathFor(user)} />;
}
