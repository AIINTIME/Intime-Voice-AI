import type { AuthUser } from "@/lib/auth/types";
import { SUB_PAGE_ROUTES, pageForPath, pageOfSub, subPageForPath, type AccessLevel, type PageKey } from "@/lib/auth/pages";

/**
 * This application has two roles, and a company ceiling above both. The platform (the Super Admin application) switches pages
 * on per company: a page the company does not have is closed for everyone in it, the Admin included (`user.companyAccess`).
 * An Admin runs the company and has every sub-page the company has, at the company's level. A User has what an Admin gave
 * them, inside that: per page and sub-page, No access, View or Edit (`user.access`, from /api/auth/me; Edit includes View).
 * Anyone with no access at all sees the "Access not granted" screen. Settings (its Profile tab) is open to everyone whose
 * company has the Settings page. (The platform's Super Admin is a separate application.)
 * This only decides what to show: the server refuses the rest.
 */
type Access = Pick<AuthUser, "role" | "pages"> & Partial<Pick<AuthUser, "access" | "companyAccess" | "companyCaps">>;

/** The "Access not granted" screen (the route keeps its old name: the website and the host list refer to it). */
export const COMING_SOON_PATH = "/coming-soon";

export function isAdmin(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && user.role === "admin";
}

/** A restricted demo account (set up elsewhere, outside this app). Keeps every menu, tab and button exactly where an
 *  Admin would see it — nothing is hidden. Only Dashboard, Agent Studio's Basic Settings tab, Telephony, Call History
 *  and Contacts actually open; clicking anything else shows a "not available for a test account" popup instead of
 *  navigating (see lib/auth/test-admin-gate.tsx) and stays on the current screen. */
export function isTestAdmin(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && user.role === "test_admin";
}

const TEST_ADMIN_PAGES: readonly PageKey[] = ["dashboard", "agent_studio", "telephony", "call_history", "contacts", "customer_support"];

/** Paths with no PageKey at all — open to any signed-in person by design (pages.ts's pageForPath returns null for them,
 *  same as the widgets demos), so they never go through testAdminAllowedKey. A test_admin account still must not use
 *  them unless explicitly named here. */
const TEST_ADMIN_BLOCKED_PATHS: readonly string[] = ["/usage"];

/** Whether a test_admin account may actually open this page key ("dashboard") or sub-page key ("agent_studio.tools") —
 *  inside Agent Studio only the Agents sub-page (Basic Settings) is open. This never hides anything by itself: it only
 *  decides whether a click navigates or pops up "not available" (test-admin-gate.tsx) and whether a direct URL to it
 *  is answered with the same message (PageGuard). */
function testAdminAllowedKey(key: string): boolean {
  const page = pageOfSub(key);
  if (!TEST_ADMIN_PAGES.includes(page as PageKey)) return false;
  if (page === "agent_studio") return key === "agent_studio" || key === "agent_studio.agents";
  return true;
}

/** True when a test_admin account may not actually use this page or sub-page key — the caller still renders the menu
 *  item, tab or button, but a click on it should pop up "not available" instead of acting. False for every other role. */
export function isLockedForTestAdmin(user: Pick<AuthUser, "role"> | null | undefined, key: string | null | undefined): boolean {
  return !!key && isTestAdmin(user) && !testAdminAllowedKey(key);
}

/** Same, for a URL path rather than a page/sub-page key — used by PageGuard (the safety net for a direct link or a typed
 *  address, since there a click was never intercepted) and by the sidebar (to lock a path with no PageKey, like Usage,
 *  which testAdminAllowedKey can never see since it only looks at page/sub-page keys). */
export function isPathLockedForTestAdmin(user: Pick<AuthUser, "role"> | null | undefined, pathname: string | null | undefined): boolean {
  if (!pathname || !isTestAdmin(user)) return false;
  if (TEST_ADMIN_BLOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) return true;
  const page = pageForPath(pathname);
  if (page) return isLockedForTestAdmin(user, page);
  const sub = subPageForPath(pathname);
  return sub !== null && isLockedForTestAdmin(user, sub);
}

const RANK: Record<AccessLevel, number> = { view: 1, edit: 2 };

/** What this person may do on a page ("agent_studio": the best of its sub-pages) or a sub-page ("agent_studio.tools"); null = No access.
 *  test_admin is not special-cased here: that restriction is enforced by intercepting navigation (see isLockedForTestAdmin /
 *  PageGuard), not by hiding what this says the account may do. */
export function levelFor(user: Access | null | undefined, key: string): AccessLevel | null {
  if (!user) return null;
  const access = user.access;
  if (access === undefined) {
    // An older backend that sends only page keys: an Admin has everything, a listed page is open at Edit, with every sub-page.
    if (isAdmin(user)) return "edit";
    return (user.pages ?? []).includes(pageOfSub(key)) ? "edit" : null;
  }
  const direct = access[key];
  if (direct) return direct;
  let best: AccessLevel | null = null;
  const prefix = key + ".";
  for (const [sub, level] of Object.entries(access)) {
    if (sub.startsWith(prefix) && (best === null || RANK[level] > RANK[best])) best = level;
  }
  return best;
}

export function canOpenSub(user: Access | null | undefined, sub: string): boolean {
  return levelFor(user, sub) !== null;
}

export function canEditSub(user: Access | null | undefined, sub: string): boolean {
  return levelFor(user, sub) === "edit";
}

/** The keys of the agent builder tabs and buttons the platform lowered to View for the person's company (empty when none). */
export function companyCapsOf(user: Pick<AuthUser, "companyCaps"> | null | undefined): readonly string[] {
  return user?.companyCaps ?? [];
}

/** True when the platform lowered this tab or button to View for the company. The server refuses a change to it as well. */
export function isViewOnlyItem(user: Pick<AuthUser, "companyCaps"> | null | undefined, key: string): boolean {
  return companyCapsOf(user).includes(key);
}

/** Can this person change or run this tab or button: the sub-page it sits on is at Edit AND the platform has not lowered it to View. */
export function canEditItem(user: Access | null | undefined, sub: string, key: string): boolean {
  return canEditSub(user, sub) && !isViewOnlyItem(user, key);
}

/** Does the person's company have the Settings page? Then Settings is open to everyone in it (the Profile tab is always on);
 *  if the platform has not switched Settings on for the company, it is closed for everyone, the Admin included. */
export function settingsOpen(user: Access | null | undefined): boolean {
  if (!user) return false;
  if (user.companyAccess === undefined) return true; // an older backend: Settings was always open
  return Object.keys(user.companyAccess).some((key) => key.startsWith("settings."));
}

/** The platform has the Settings page on at View only for this company: no Settings sub-page is at Edit. Every Settings tab is
 *  then look-only for everyone in the company, the Admin included, and so is a person's own profile. */
export function settingsViewOnly(user: Access | null | undefined): boolean {
  if (!user || user.companyAccess === undefined) return false;
  const levels = Object.entries(user.companyAccess).filter(([key]) => key.startsWith("settings."));
  return levels.length > 0 && levels.every(([, level]) => level !== "edit");
}

/** The Audit Logs screen (Account section, after Settings). */
export function isAuditLogsPath(pathname: string | null | undefined): boolean {
  return !!pathname && (pathname === "/audit-logs" || pathname.startsWith("/audit-logs/"));
}

/** Can this person open this page (at least one of its sub-pages). */
export function canOpenPage(user: Access | null | undefined, page: PageKey): boolean {
  if (!user) return false;
  if (page === "settings") return settingsOpen(user);
  return levelFor(user, page) !== null;
}

/** Can this person use the tenant app at all: at least one sub-page open (an Admin only if the company has pages). A
 *  test_admin account always can — its five pages are fixed by the role, not by whatever access record (if any) the
 *  backend has on file for this particular account. */
export function canUseApp(user: Access | null | undefined): boolean {
  if (!user) return false;
  if (isTestAdmin(user)) return true;
  if (user.access !== undefined) return Object.keys(user.access).length > 0;
  if (isAdmin(user)) return true; // an older backend
  return (user.pages ?? []).length > 0;
}

/** Can this person open this path. Settings is open to every signed-in person whose company has it (its Profile tab is always
 *  on). A path that belongs to no sub-page (the widgets demos) is open to anyone who can use the app. */
export function canOpenPath(user: Access | null | undefined, pathname: string | null | undefined): boolean {
  if (!user) return false;
  // Audit Logs is the company's own security record: an Admin only (the server refuses everyone else), and not a page the platform
  // switches per company, so it has no sub-page key.
  if (isAuditLogsPath(pathname)) return isAdmin(user) && canUseApp(user);
  const page = pageForPath(pathname);
  if (page === "settings") return settingsOpen(user);
  if (!canUseApp(user)) return false;
  const sub = subPageForPath(pathname);
  return sub === null || canOpenSub(user, sub);
}

/** Where a page opens for this person: the first of its sub-pages they may open (null if none). */
export function pageHome(user: Access | null | undefined, page: PageKey): string | null {
  if (page === "settings") return settingsOpen(user) ? "/settings" : null;
  const route = SUB_PAGE_ROUTES.find((r) => r.home && pageOfSub(r.sub) === page && canOpenSub(user, r.sub));
  return route?.home ?? null;
}

/** Where a signed-in person belongs: the page they asked for if they may open it, else the first one they may, else the
 *  "Access not granted" screen. */
export function homePathFor(user: Access | null | undefined, appPath = "/dashboard"): string {
  if (!user) return COMING_SOON_PATH;
  if (canOpenPath(user, appPath)) return appPath;
  const first = SUB_PAGE_ROUTES.find((route) => route.home && canOpenSub(user, route.sub));
  return first?.home ?? COMING_SOON_PATH;
}

