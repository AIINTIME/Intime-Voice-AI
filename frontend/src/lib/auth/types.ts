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
}

/** The signed-in person, as returned by the backend (`/api/auth/me`). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  /** "super_admin" | "admin" | "user" */
  role: string;
  /** "Super Admin" | "Admin" | "User" */
  roleLabel: string;
  isActive: boolean;
  emailVerified: boolean;
  hasPassword: boolean;
  /** External logins linked to this account, e.g. ["google"]. */
  providers: string[];
  lastLoginAt: string | null;
  createdAt: string;
  /** Absent when talking to a backend that doesn't know about consent yet. */
  consent?: ConsentState | null;
}

/** Body of login / register / refresh / change-password responses. */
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
  accessToken: string;
  refreshToken: string;
  /** When the access token expires (ms since epoch). */
  accessExpiresAt: number;
}
