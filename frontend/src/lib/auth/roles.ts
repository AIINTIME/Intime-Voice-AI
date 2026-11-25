import type { AuthUser } from "@/lib/auth/types";
import { PAGE_ROUTES, pageForPath, type PageKey } from "@/lib/auth/pages";

/**
 * This application has two roles. An Admin runs a tenant and can open every page. A User opens only the pages an Admin
 * switched on for them (`user.pages`, from /api/auth/me). A User with no pages yet sees the "coming soon" page.
 * (The platform's Super Admin is a separate application.) This only decides what to show: the server refuses the rest.
 */
type Access = Pick<AuthUser, "role" | "pages">;

export const COMING_SOON_PATH = "/coming-soon";

export function isAdmin(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && user.role === "admin";
}

export function canOpenPage(user: Access | null | undefined, page: PageKey): boolean {
  if (!user) return false;
  return isAdmin(user) || (user.pages ?? []).includes(page);
}

/** Can this person use the tenant app at all: an Admin, or a User with at least one page. */
export function canUseApp(user: Access | null | undefined): boolean {
  return !!user && (isAdmin(user) || (user.pages ?? []).length > 0);
}

/** Can this person open this path. A path that belongs to no page (the widgets demos) is open to anyone who can use the app. */
export function canOpenPath(user: Access | null | undefined, pathname: string | null | undefined): boolean {
  if (!canUseApp(user)) return false;
  const page = pageForPath(pathname);
  return page === null || canOpenPage(user, page);
}

/** Where a signed-in person belongs: the page they asked for if they may open it, else the first page they may open,
 *  else the coming-soon page. */
export function homePathFor(user: Access | null | undefined, appPath = "/dashboard"): string {
  if (!canUseApp(user)) return COMING_SOON_PATH;
  if (canOpenPath(user, appPath)) return appPath;
  const first = PAGE_ROUTES.find((route) => canOpenPage(user, route.page));
  return first ? first.home : COMING_SOON_PATH;
}
