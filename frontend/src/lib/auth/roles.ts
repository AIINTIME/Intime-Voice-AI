import type { AuthUser } from "@/lib/auth/types";

/**
 * Roles that can use the tenant app (the dashboard, Agent Studio, Calls, ...): Admin only for now. User accounts are
 * shown the "coming soon" page instead (Phase 7 replaces this with per-page access that an Admin switches on).
 * This application has only the Admin and User roles; the platform's Super Admin is a separate application.
 * The website's "Get Started" button (public/landing/assets/hi-hello-get-started.js) follows the same rule.
 */
export const APP_ACCESS_ROLES: readonly string[] = ["admin"];

export const COMING_SOON_PATH = "/coming-soon";

export function canUseApp(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && APP_ACCESS_ROLES.includes(user.role);
}

/** Where a signed-in person belongs: Admin to the tenant app (or the page they asked for), everyone else to the
 *  coming-soon page. */
export function homePathFor(user: Pick<AuthUser, "role"> | null | undefined, appPath = "/dashboard"): string {
  return canUseApp(user) ? appPath : COMING_SOON_PATH;
}
