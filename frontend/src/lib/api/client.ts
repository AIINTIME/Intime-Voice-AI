import { API_BASE_URL } from "@/lib/api/base-url";
import { getAccessToken, refreshSession } from "@/lib/auth/session";

/** Sent on `window` when the server refuses a request because the company's Admin has not accepted the agreement. */
export const CONSENT_REQUIRED_EVENT = "hh:consent-required";

function announceIfConsentRequired(res: Response): void {
  if (res.status !== 403 || typeof window === "undefined") return;
  res
    .clone()
    .json()
    .then((body: { detail?: { code?: string } }) => {
      if (body?.detail?.code === "consent_required") window.dispatchEvent(new Event(CONSENT_REQUIRED_EVENT));
    })
    .catch(() => undefined); // not JSON: an ordinary 403
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * fetch() that sends the login token (`Authorization: Bearer ...`). The access token is renewed first if it is
 * about to expire, and a 401 gets one renew-and-retry; if the refresh token is no longer valid the session is
 * cleared and the app returns to the login page. Signed-out requests go out without a token, unchanged.
 */
export async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const send = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  };
  const token = await getAccessToken();
  let res = await send(token);
  if (res.status === 401 && token) {
    const fresh = await refreshSession();
    if (fresh) res = await send(fresh.accessToken);
  }
  announceIfConsentRequired(res);
  return res;
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authFetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new ApiError(res.status, body || res.statusText);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Absolute backend URL for a path — for plain links (e.g. an attachment download opened in a new tab). */
export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

/** Fetches a file response and returns a `blob:` object URL for it — for in-page playback (an
 *  `<audio>`/wavesurfer.js source) of an endpoint that needs the Authorization header, which a
 *  bare `<audio src>`/`<a href>` can never send. The caller must `URL.revokeObjectURL(...)` it
 *  (e.g. on unmount) once done, or the blob leaks for the life of the page. */
export async function apiBlobUrl(path: string): Promise<string> {
  const res = await authFetch(`${API_BASE_URL}${path}`);
  if (!res.ok) {
    throw new ApiError(res.status, await res.text());
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

/** multipart/form-data POST (file uploads). Deliberately sets NO Content-Type: the browser must add it
 *  itself so the multipart boundary is included — `apiRequest` would force application/json. */
export async function apiUpload<T>(path: string, body: FormData): Promise<T> {
  const res = await authFetch(`${API_BASE_URL}${path}`, { method: "POST", body });
  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(res.status, text || res.statusText);
  }
  return res.json() as Promise<T>;
}

/** Fetches a file response (e.g. a CSV export) and triggers a real browser download — for
 *  endpoints that return Content-Disposition: attachment rather than JSON. */
export async function apiDownload(path: string, fallbackFilename: string): Promise<void> {
  const res = await authFetch(`${API_BASE_URL}${path}`);
  if (!res.ok) {
    throw new ApiError(res.status, await res.text());
  }

  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^"]+)"?/.exec(disposition);
  const filename = match?.[1] ?? fallbackFilename;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
