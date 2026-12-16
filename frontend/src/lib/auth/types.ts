/** Where the person stands on the "Corporate / Business User Consent & Declaration" (see features/consent). */
export interface ConsentState {
  /** False only while the database update for consent hasn't been applied: nothing is enforced then. */
  enabled: boolean;
  /** Accepted the current version and has not withdrawn it. */
  accepted: boolean;
  /** The version that has to be accepted right now. */
  version: string;
  acceptedAt: string | null;
  withdrawnAt: string | null;
  /** From the last acceptance (kept after a withdrawal, to pre-fill the form). */
  organisationName: string | null;
  designation: string | null;
  /** True when this person has not signed it themselves: their organisation's Admin accepted it and it covers their account
   *  (a User added by an Admin), so they are not shown the form. */
  coveredByOrganisation?: boolean;
  /** True for a User who is NOT covered: the company's Admin has to accept the agreement before this person can use the app. */
  waitingForAdmin?: boolean;
}

/** The signed-in person, as returned by the backend (`/api/auth/me`). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  /** "admin" | "user" | "test_admin" (a restricted demo account, set up outside this app — see lib/auth/roles.ts) */
  role: string;
  /** "Admin" | "User" */
  roleLabel: string;
  /** The company this person belongs to. */
  tenant: { id: string; name: string; slug: string };
  /** The page keys this person may open (inside what the company has), e.g. "dashboard", "agent_studio". */
  pages: string[];
  /** What this person may do on each sub-page ("agent_studio.tools": "view" | "edit"); a missing sub-page means No access.
   *  An Admin gets every sub-page the company has, at the company's level. Absent when talking to an older backend. */
  access?: Record<string, "view" | "edit">;
  /** What the platform switched on for this person's company, per sub-page: the ceiling for everyone in it (Admin included).
   *  Empty: the company has no pages, so nobody can open anything. Absent when talking to an older backend. */
  companyAccess?: Record<string, "view" | "edit">;
  /** The agent builder tabs and buttons the platform lowered to View for this company, everyone in it included, for example
   *  "agent_studio.agents.tab.voice_models" or "agent_studio.agents.action.publish". A key not listed is at Edit. Absent when
   *  talking to an older backend (nothing is capped then). */
  companyCaps?: string[];
  subscribed: boolean;
  isActive: boolean;
  emailVerified: boolean;
  hasPassword: boolean;
  /** External logins linked to this account, e.g. ["google"]. */
  providers: string[];
  lastLoginAt: string | null;
  createdAt: string;
  /** Absent when talking to a backend that doesn't know about consent yet. */
  consent?: ConsentState | null;
  /** True for an Admin who has never completed a login: the Super Admin assigned their first password over
   *  email, so the app shows a mandatory "change your password" screen instead of the app until they set one
   *  of their own. Never true for a User. */
  mustChangePassword: boolean;
}

/** Body of login / refresh / change-password responses. */
export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  /** Access-token lifetime in seconds. */
  expiresIn: number;
  user: AuthUser;
}

/** What we keep in the browser between page loads. */
export interface StoredSession {
  /** Cached for the public site's CTA label; app access is checked separately. */
  role?: string;
  /** Whether this person can use the app at all (an Admin, or a User with at least one page); for the website's button. */
  app?: boolean;
  accessToken: string;
  refreshToken: string;
  /** When the access token expires (ms since epoch). */
  accessExpiresAt: number;
  /** "Keep me signed in" at login. true: kept in localStorage, so it survives closing the browser, for as long as the
   *  refresh token lives. false: kept in sessionStorage instead — gone the moment this tab/window is closed, and never
   *  shared with a new one. Carried forward on every token rotation and profile edit, so it can't change mid-session. */
  remember: boolean;
}
