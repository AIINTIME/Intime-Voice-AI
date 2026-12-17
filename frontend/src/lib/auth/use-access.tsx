"use client";

import { useMemo, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { canEditItem, canEditSub, canOpenSub, companyCapsOf, isAdmin, isLockedForTestAdmin, isTestAdmin, isViewOnlyItem } from "@/lib/auth/roles";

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
      /** A restricted demo account: Dashboard, Agent Studio (Basic Settings only), Telephony, Call History, Contacts — nothing else. */
      isTestAdmin: isTestAdmin(user),
      /** True when a test_admin account may not actually use this page/sub-page/tab key. Nothing is hidden for it: the
       *  caller still renders the item and uses this only to pop up "not available" on click instead of navigating. */
      isLocked: (key: string) => isLockedForTestAdmin(user, key),
      /** View or Edit on this page or sub-page. */
      canView: (key: string) => canOpenSub(user, key),
      /** Edit on this page or sub-page (creating, changing, deleting, running). */
      canEdit: (key: string) => canEditSub(user, key),
      /** The platform lowered this agent builder tab or button to View for the whole company (the Admin included). */
      isViewOnlyItem: (key: string) => isViewOnlyItem(user, key),
      /** Every tab and button key the platform lowered to View for the company. */
      caps: companyCapsOf(user),
      /** Edit on the sub-page AND the tab or button is not View only. */
      canEditItem: (sub: string, key: string) => canEditItem(user, sub, key),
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

/** The tooltip on a button the platform lowered to View for the company. */
export const VIEW_ONLY_TIP = "View only for your organization";

/**
 * A button the platform may have lowered to View for the whole company (the Admin included).
 *  - the sub-page is at View for this person: the button is not shown (the same as `EditOnly`)
 *  - only this button is at View: it stays on screen, switched off, with a short tooltip
 *  - otherwise: shown and working
 * The server refuses the change as well, so this only decides what to show. `className` is the layout of the wrapper (a menu entry
 * needs "flex w-full").
 */
export function ItemGate({ sub, item, children, className = "inline-flex" }: { sub: string; item: string; children: ReactNode; className?: string }) {
  const { canEdit, isViewOnlyItem } = useAccess();
  if (!canEdit(sub)) return null;
  if (!isViewOnlyItem(item)) return <>{children}</>;
  return (
    // `inert`: nothing inside can be clicked or focused, so the wrapper receives the hover and shows the tooltip.
    <span title={VIEW_ONLY_TIP} className={`${className} cursor-not-allowed`} onClick={(e) => e.stopPropagation()}>
      <fieldset disabled inert aria-label="View only" className="contents [&_:disabled]:cursor-not-allowed [&_button:disabled]:opacity-60 [&_a]:opacity-60">
        {children}
      </fieldset>
    </span>
  );
}

/**
 * For screens that are mock or local only (Second Brain, Simulation, the Settings tabs ...): a person with View only still
 * sees the screen, but every control inside it is switched off. Do not use it where a View person must still open details,
 * search or page through a list: hide the write buttons with `EditOnly` there instead.
 */
export function ReadOnlyScope({ sub, item, children }: { sub: string; item?: string; children: ReactNode }) {
  const { canEdit, canEditItem } = useAccess();
  // `item`: a tab or button the platform may have lowered to View for the company, on top of the sub-page level.
  if (item ? canEditItem(sub, item) : canEdit(sub)) return <>{children}</>;
  return (
    <fieldset disabled className="contents [&_:disabled]:cursor-not-allowed [&_button:disabled]:opacity-60" aria-label="View only">
      {children}
    </fieldset>
  );
}
