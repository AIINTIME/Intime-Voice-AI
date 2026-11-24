"use client";

import { useMemo, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { canEditSub, canOpenSub, isAdmin } from "@/lib/auth/roles";

/**
 * What the signed-in person may do on each page or sub-page ("agent_studio.tools"). An Admin may do everything; a User has
 * No access, View or Edit per sub-page, set by their Admin. This only decides what to SHOW (hide a button, switch a form
 * off): the server refuses a write from a person who only has View, whatever the screen shows.
 */
export function useAccess() {
  const { user } = useAuth();
  return useMemo(
    () => ({
      isAdmin: isAdmin(user),
      /** View or Edit on this page or sub-page. */
      canView: (key: string) => canOpenSub(user, key),
      /** Edit on this page or sub-page (creating, changing, deleting, running). */
      canEdit: (key: string) => canEditSub(user, key),
    }),
    [user],
  );
}

/** True when the person may change things on this sub-page. */
export function useCanEdit(sub: string): boolean {
  return useAccess().canEdit(sub);
}

/** Shows its children only to someone with Edit on the sub-page (a create, edit, delete or run button, for example). */
export function EditOnly({ sub, children, fallback = null }: { sub: string; children: ReactNode; fallback?: ReactNode }) {
  return useCanEdit(sub) ? <>{children}</> : <>{fallback}</>;
}

/**
 * For screens that are mock or local only (Second Brain, Simulation, the Settings tabs ...): a person with View only still
 * sees the screen, but every control inside it is switched off. Do not use it where a View person must still open details,
 * search or page through a list: hide the write buttons with `EditOnly` there instead.
 */
export function ReadOnlyScope({ sub, children }: { sub: string; children: ReactNode }) {
  const canEdit = useCanEdit(sub);
  if (canEdit) return <>{children}</>;
  return (
    <fieldset disabled className="contents [&_:disabled]:cursor-not-allowed [&_button:disabled]:opacity-60" aria-label="View only">
      {children}
    </fieldset>
  );
}
