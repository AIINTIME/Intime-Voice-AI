import type { AuthUser } from "@/lib/auth/types";
import { SUB_PAGE_ROUTES, pageForPath, pageOfSub, subPageForPath, type AccessLevel, type PageKey } from "@/lib/auth/pages";

/**
 * This application has two roles. An Admin runs a tenant and has every page and sub-page at Edit. A User has what an Admin
 * gave them: per page and sub-page, No access, View or Edit (`user.access`, from /api/auth/me; Edit includes View).
 * A User with no access at all sees the "Access not granted" screen. Profile and change-password (in Settings) are open to
 * everyone. (The platform's Super Admin is a separate application.)
 * This only decides what to show: the server refuses the rest.
 */
type Access = Pick<AuthUser, "role" | "pages"> & Partial<Pick<AuthUser, "access">>;

/** The "Access not granted" screen (the route keeps its old name: the website and the host list refer to it). */
export const COMING_SOON_PATH = "/coming-soon";

export function isAdmin(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && user.role === "admin";
}

const RANK: Record<AccessLevel, number> = { view: 1, edit: 2 };

/** What this person may do on a page ("agent_studio": the best of its sub-pages) or a sub-page ("agent_studio.tools"); null = No access. */
export function levelFor(user: Access | null | undefined, key: string): AccessLevel | null {
  if (!user) return null;
  if (isAdmin(user)) return "edit";
  const access = user.access;
  if (access === undefined) {
    // An older backend that sends only page keys: a listed page is open at Edit, with every sub-page.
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

/** Can this person open this page (at least one of its sub-pages). Settings is open to everyone: Profile is always on. */
export function canOpenPage(user: Access | null | undefined, page: PageKey): boolean {
  if (!user) return false;
  if (page === "settings") return true;
  return levelFor(user, page) !== null;
}

/** Can this person use the tenant app at all: an Admin, or a User with at least one sub-page. */
export function canUseApp(user: Access | null | undefined): boolean {
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (user.access !== undefined) return Object.keys(user.access).length > 0;
  return (user.pages ?? []).length > 0;
}

/** Can this person open this path. Settings is open to every signed-in person (its Profile tab is always on). A path that
 *  belongs to no sub-page (the widgets demos) is open to anyone who can use the app. */
export function canOpenPath(user: Access | null | undefined, pathname: string | null | undefined): boolean {
  if (!user) return false;
  if (pageForPath(pathname) === "settings") return true;
  if (!canUseApp(user)) return false;
  const sub = subPageForPath(pathname);
  return sub === null || canOpenSub(user, sub);
}

/** Where a page opens for this person: the first of its sub-pages they may open (null if none). */
export function pageHome(user: Access | null | undefined, page: PageKey): string | null {
  if (page === "settings") return user ? "/settings" : null;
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

