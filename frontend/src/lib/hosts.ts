/**
 * Which site is which.
 *
 * In production one Next.js app serves two hosts: the public website (hiandhello.ai) and the product (app.hiandhello.ai).
 * Split mode switches on only when BOTH NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_APP_URL are set. Without them (the default for
 * `npm run dev`) every page is served from whatever host you open, exactly as before, so local work needs no setup.
 *
 * This file has no Next.js imports: it is used by the proxy, route handlers and client components alike.
 */
const trim = (u: string) => u.replace(/\/+$/, "");
const siteEnv = process.env.NEXT_PUBLIC_SITE_URL;
const appEnv = process.env.NEXT_PUBLIC_APP_URL;

/** Canonical origin of the public website (used for SEO tags, sitemap and links back from the app). */
export const SITE_URL = trim(siteEnv || "https://hiandhello.ai"); // || not ??: a Docker ARG that was not passed arrives as an empty string
/** Origin of the product (login, sign-up, dashboard and every other functional page). Empty when split mode is off. */
export const APP_URL = appEnv ? trim(appEnv) : "";
export const SPLIT_HOSTS = Boolean(siteEnv && appEnv);

export type HostKind = "marketing" | "app" | "dev";

const hostnameOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
};
const SITE_HOST = hostnameOf(SITE_URL);
const APP_HOST = hostnameOf(APP_URL);

/** Classifies a request by its Host header (use x-forwarded-host first when behind nginx). Unknown hosts (localhost, IPs, previews) are "dev". */
export function hostKind(hostHeader: string | null | undefined): HostKind {
  if (!SPLIT_HOSTS || !hostHeader) return "dev";
  const host = hostHeader.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  if (host === APP_HOST) return "app";
  if (host === SITE_HOST || host === `www.${SITE_HOST}`) return "marketing";
  return "dev";
}

/** Link to a page of the public website: absolute from the app in split mode, plain relative otherwise. */
export const siteHref = (path: string) => (SPLIT_HOSTS ? `${SITE_URL}${path}` : path);
/** Link to a page of the product: absolute from the website in split mode, plain relative otherwise. */
export const appHref = (path: string) => (SPLIT_HOSTS ? `${APP_URL}${path}` : path);

/**
 * Parent domain for the small "signed in" hint cookie shared by both hosts (".hiandhello.ai"), so the website can show
 * "Get Started" instead of "Log in" to someone who signed in on the app host. Empty (host-only cookie) when not split.
 */
export const COOKIE_DOMAIN = SPLIT_HOSTS && APP_HOST.endsWith(`.${SITE_HOST}`) ? `.${SITE_HOST}` : "";

/** First path segments that belong to the product. On the website host these redirect to the app host. */
export const APP_PATH_PREFIXES = [
  "/login",
  "/signup",
  "/logout",
  "/coming-soon",
  "/install",
  "/dashboard",
  "/integrations",
  "/calls",
  "/settings",
  "/simulation",
  "/agent-studio",
  "/telephony",
  "/evaluations",
  "/widgets",
  "/second-brain",
  "/campaigns",
  "/developers",
  "/super-admin",
] as const;

export function isAppPath(pathname: string) {
  return APP_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
