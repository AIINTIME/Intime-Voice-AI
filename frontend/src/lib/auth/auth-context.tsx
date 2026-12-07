"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, CONSENT_REQUIRED_EVENT } from "@/lib/api/client";
import * as authApi from "@/lib/auth/api";
import { onSessionChange, readSession } from "@/lib/auth/session";
import type { AuthUser } from "@/lib/auth/types";

/**
 * loading         — checking the stored session
 * authenticated   — `user` is set
 * unauthenticated — no (valid) session: send them to /login
 * unavailable     — there is a session but the server couldn't be reached; it may still be valid
 */
export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "unavailable";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (tenant: string, email: string, password: string, remember: boolean) => Promise<AuthUser>;
  /** Signs out and goes to the landing page. */
  logout: () => void;
  /** Replace the cached user after an edit (profile name, password change, ...). */
  setUser: (user: AuthUser) => void;
  /** Re-check the session (used by the "Try again" button when the server was unreachable). */
  reload: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [attempt, setAttempt] = useState(0);
  // True while an explicit log out is leaving for the landing page, so the "session ended" handler below
  // (which sends people to /login) stays out of the way.
  const loggingOut = useRef(false);

  // Check the stored session on load (and on "Try again"). authFetch inside fetchMe renews an expired access
  // token on the way, so a person returning after 30+ minutes is still signed in as long as the refresh token lives.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!readSession()) {
        setUserState(null);
        setStatus("unauthenticated");
        return;
      }
      try {
        const me = await authApi.fetchMe();
        if (cancelled) return;
        setUserState(me);
        setStatus("authenticated");
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          setUserState(null);
          setStatus("unauthenticated");
        } else {
          setStatus("unavailable");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // The server refused a request because the company's Admin has not accepted the agreement: read who this person is again, so the
  // app shows the "waiting for your Admin" screen. (At most once every few seconds, however many requests were refused.)
  const lastConsentCheck = useRef(0);
  useEffect(() => {
    const onConsentRequired = () => {
      const now = Date.now();
      if (now - lastConsentCheck.current < 5000) return;
      lastConsentCheck.current = now;
      setStatus("loading");
      setAttempt((n) => n + 1);
    };
    window.addEventListener(CONSENT_REQUIRED_EVENT, onConsentRequired);
    return () => window.removeEventListener(CONSENT_REQUIRED_EVENT, onConsentRequired);
  }, []);

  // Signed out elsewhere (another tab, or the refresh token was rejected): drop to the login page.
  useEffect(
    () =>
      onSessionChange(() => {
        if (!readSession() && !loggingOut.current) {
          setUserState(null);
          setStatus("unauthenticated");
        }
      }),
    [],
  );

  const login = useCallback(async (tenant: string, email: string, password: string, remember: boolean) => {
    const me = await authApi.login(tenant, email, password, remember);
    setUserState(me);
    setStatus("authenticated");
    return me;
  }, []);

  const logout = useCallback(() => {
    loggingOut.current = true;
    authApi.logout();
    // A full page load (not a client-side route change): "/" is the separate static landing site, not a Next page.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }, []);

  const setUser = useCallback((next: AuthUser) => {
    setUserState(next);
  }, []);

  const reload = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, login, logout, setUser, reload }),
    [status, user, login, logout, setUser, reload],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/** Initials for an avatar: "Mainak Chaudhuri" -> "MC". */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]);
  return (letters.length > 1 ? letters[0] + letters[letters.length - 1] : letters[0] ?? "?").toUpperCase();
}
