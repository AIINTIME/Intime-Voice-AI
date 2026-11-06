import type { AuthUser } from "@/lib/auth/types";

/**
 * Roles that can use the app right now. Admin and User accounts sign in fine but are shown the "coming soon"
 * page instead. To open the app to more roles later, add them here — it is the only place this is decided.
 */
export const APP_ACCESS_ROLES: readonly string[] = ["super_admin"];

export const COMING_SOON_PATH = "/coming-soon";

export function canUseApp(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return !!user && APP_ACCESS_ROLES.includes(user.role);
}
