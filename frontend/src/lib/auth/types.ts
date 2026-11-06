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
  accessToken: string;
  refreshToken: string;
  /** When the access token expires (ms since epoch). */
  accessExpiresAt: number;
}
