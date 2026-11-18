import type { AuthUser } from "@/lib/auth/types";

/**
 * Roles that can use the tenant app (the dashboard, Agent Studio, Calls, ...): Admin only. User accounts are shown the
 * "coming soon" page instead. Super Admin has its own, separate dashboard at SUPER_ADMIN_PATH (a blank shell for now).
 * To open the tenant app to more roles later, add them here. The website's "Get Started" button
 * (public/landing/assets/hi-hello-get-started.js) follows the same rule.
 */
export const APP_ACCESS_ROLES: readonly string[] = ["admin"];

export const COMING_SOON_PATH = "/coming-soon";
export const SUPER_ADMIN_PATH = "/super-admin";

export function canUseApp(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && APP_ACCESS_ROLES.includes(user.role);
}

export function isSuperAdmin(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && user.role === "super_admin";
}

/** Where a signed-in person belongs: Admin to the tenant app (or the page they asked for), Super Admin to the
 *  Super Admin dashboard, everyone else to the coming-soon page. */
export function homePathFor(user: Pick<AuthUser, "role"> | null | undefined, appPath = "/dashboard"): string {
  if (canUseApp(user)) return appPath;
  if (isSuperAdmin(user)) return SUPER_ADMIN_PATH;
  return COMING_SOON_PATH;
}
