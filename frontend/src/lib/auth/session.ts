import { API_BASE_URL } from "@/lib/api/base-url";
import { COOKIE_DOMAIN, SPLIT_HOSTS } from "@/lib/hosts";
import type { AuthResponse, StoredSession } from "@/lib/auth/types";
import { canUseApp } from "@/lib/auth/roles";

/**
 * Browser-side session: the access token (30 min) + refresh token, kept in localStorage so a reload or a
 * second tab stays signed in. localStorage is readable by any script on the page, so the app must never
 * render untrusted HTML; the refresh token is rotated on every use, which limits what a copy is worth.
 *
 * This file has no React in it on purpose — `lib/api/client.ts` uses it to attach the token to every request.
 */

const STORAGE_KEY = "intime-auth-session";
/** Renew the access token this long before it actually expires, so a request never goes out with a dead one. */
const REFRESH_SKEW_MS = 30_000;

type Listener = () => void;
const listeners = new Set<Listener>();
function emit() {
  listeners.forEach((l) => l());
}

export function readSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof s.accessToken === "string" && typeof s.refreshToken === "string" && typeof s.accessExpiresAt === "number") {
      return s as StoredSession;
    }
  } catch {
    /* corrupt entry — treat as signed out */
  }
  return null;
}

export function sessionFromResponse(res: Pick<AuthResponse, "accessToken" | "refreshToken" | "expiresIn" | "user">): StoredSession {
  return {
    role: res.user.role,
    app: canUseApp(res.user),
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    accessExpiresAt: Date.now() + res.expiresIn * 1000,
  };
}

/**
 * The public website (another host) can't read this host's localStorage, so when the two are split we also leave a small
 * "signed in" hint cookie on their shared parent domain. It carries the role only, never a token, and is used just to show
 * "Get Started" instead of "Log in" on the website. Cleared with the session.
 */
const HINT_COOKIE = "hh_auth_hint";
function setHint(role: string | null, app?: boolean) {
  if (!SPLIT_HOSTS || typeof document === "undefined") return;
  const base = `${HINT_COOKIE}=`;
  const attrs = `; path=/${COOKIE_DOMAIN ? `; domain=${COOKIE_DOMAIN}` : ""}; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
  document.cookie = role === null
    ? `${base}; max-age=0${attrs}`
    : `${base}${encodeURIComponent(JSON.stringify({ role, app }))}; max-age=2592000${attrs}`;
}

export function saveSession(session: StoredSession) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* storage blocked (private mode) — the session then lasts until the page closes only */
  }
  setHint(session.role ?? null, session.app);
  emit();
}

export function clearSession() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  setHint(null);
  emit();
}

/** Called when the stored session changes — here or in another tab (logout, refresh). Returns an unsubscribe. */
export function onSessionChange(listener: Listener): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

let inFlight: Promise<StoredSession | null> | null = null;

/**
 * Swaps the refresh token for a new pair. One request at a time per tab (concurrent callers share it).
 * Returns the new session, or null if the refresh token was rejected — in which case the session is cleared
 * and the app sends the person back to the login page. A network error returns null but keeps the session.
 */
export function refreshSession(): Promise<StoredSession | null> {
  if (inFlight) return inFlight;
  const current = readSession();
  if (!current) return Promise.resolve(null);

  inFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (res.ok) {
        const session = sessionFromResponse((await res.json()) as AuthResponse);
        saveSession(session);
        return session;
      }
      if (res.status === 401 || res.status === 403) {
        // Another tab may have rotated the token a moment ago; if so, its newer session is the valid one.
        const latest = readSession();
        if (latest && latest.refreshToken !== current.refreshToken) return latest;
        clearSession();
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** A usable access token, renewing it first if it is about to expire. Null when signed out. */
export async function getAccessToken(): Promise<string | null> {
  const s = readSession();
  if (!s) return null;
  if (s.accessExpiresAt - Date.now() > REFRESH_SKEW_MS) return s.accessToken;
  const fresh = await refreshSession();
  return fresh?.accessToken ?? null;
}
