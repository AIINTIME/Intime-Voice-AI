import { API_BASE_URL } from "@/lib/api/base-url";
import { ApiError, apiRequest } from "@/lib/api/client";
import { clearSession, readSession, saveSession, sessionFromResponse } from "@/lib/auth/session";
import type { AuthResponse, AuthUser } from "@/lib/auth/types";

/** The readable message from a failed auth call (the backend replies `{"detail": "..."}`). */
export function authErrorMessage(e: unknown, fallback = "Something went wrong. Please try again."): string {
  if (e instanceof ApiError) {
    try {
      const parsed = JSON.parse(e.message);
      if (typeof parsed?.detail === "string") return parsed.detail;
      if (Array.isArray(parsed?.detail) && typeof parsed.detail[0]?.msg === "string") return parsed.detail[0].msg;
    } catch {
      /* not JSON */
    }
    return e.message || fallback;
  }
  if (e instanceof TypeError) return "Can't reach the server. Check your connection and try again.";
  return fallback;
}

/** Login and sign-up aren't authenticated yet, so they bypass `apiRequest` (no token to attach, no refresh-on-401). */
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, (await res.text()) || res.statusText);
  return res.json() as Promise<T>;
}

/** `remember` is "Keep me signed in": true keeps the session in localStorage (survives closing the browser),
 *  false in sessionStorage (gone once this tab/window closes). See lib/auth/session.ts. */
export async function login(tenant: string, email: string, password: string, remember: boolean): Promise<AuthUser> {
  const res = await post<AuthResponse>("/api/auth/login", { tenant, email, password });
  saveSession(sessionFromResponse(res, remember));
  return res.user;
}

/** What company sign-up answers: the company exists but is on verification, so there is no session. */
export interface RegisterResult {
  /** The company's status: "onboarding" (shown as "On verification"). */
  status: string;
  company: string;
  message: string;
}

/** Signs up a company and its first account, an Admin, with NO password: the Super Admin verifies the company, sets the
 *  first password and shares it. `gstin` is optional. Nobody can log in until then. */
export async function registerCompany(companyName: string, name: string, email: string, gstin: string): Promise<RegisterResult> {
  return post<RegisterResult>("/api/auth/register", { companyName, name, email, gstin: gstin.trim() || null });
}

/** What forgot-password answers: always the same message, whether or not the email belongs to an account. */
export interface ForgotPasswordResult {
  message: string;
}

/** Requests a password-reset email. Never reveals whether the address is registered — see
 *  backend/app/routers/auth.py::forgot_password. Issues no session. */
export async function forgotPassword(email: string): Promise<ForgotPasswordResult> {
  return post<ForgotPasswordResult>("/api/auth/forgot-password", { email });
}

/** Consumes a one-time reset link (the `token` from its URL) and sets a new password. Every other
 *  session is signed out; this device gets a fresh one, which we store — reached before being signed
 *  in at all, unlike changePassword below. */
export async function resetPassword(token: string, newPassword: string): Promise<AuthUser> {
  const res = await post<AuthResponse>("/api/auth/reset-password", { token, newPassword });
  saveSession(sessionFromResponse(res, true)); // no "keep me signed in" checkbox on this form — same default as a remembered login
  return res.user;
}

/** Signs out on this device at once, and tells the server to revoke the refresh token in the background
 *  (`keepalive` lets that request finish even though the page is about to navigate away). */
export function logout(): void {
  const s = readSession();
  clearSession();
  if (!s) return;
  fetch(`${API_BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: s.refreshToken }),
    keepalive: true,
  }).catch(() => {
    /* the token expires on its own; nothing more to do */
  });
}

export async function fetchMe(): Promise<AuthUser> {
  const user = await apiRequest<AuthUser>("/api/auth/me");
  const session = readSession();
  if (session && session.role !== user.role) saveSession({ ...session, role: user.role });
  return user;
}

export const updateProfile = (name: string) =>
  apiRequest<AuthUser>("/api/auth/me", { method: "PATCH", body: JSON.stringify({ name }) });

/** Sets a new password. Every other device is signed out; this one gets fresh tokens, which we store — kept in
 *  whichever of localStorage/sessionStorage this device's session already lives in ("keep me signed in" can't
 *  change mid-session, only by logging in again). */
export async function changePassword(currentPassword: string, newPassword: string): Promise<AuthUser> {
  const remember = readSession()?.remember ?? true;
  const res = await apiRequest<AuthResponse>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  saveSession(sessionFromResponse(res, remember));
  return res.user;
}

/** Accepts the business-user agreement on behalf of an organisation. Returns the person with their new consent state. */
export const acceptConsent = (organisationName: string, designation: string) =>
  apiRequest<AuthUser>("/api/auth/consent", {
    method: "POST",
    body: JSON.stringify({ organisationName, designation, agree: true }),
  });

/** Withdraws the agreement. The caller signs the person out afterwards; it is asked for again at the next sign-in. */
export const withdrawConsent = () => apiRequest<AuthUser>("/api/auth/consent/withdraw", { method: "POST" });
