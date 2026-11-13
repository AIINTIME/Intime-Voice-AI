import { NextResponse, type NextRequest } from "next/server";

/** The static marketing pages in public/landing, by the URL they are served at. */
const LANDING_PAGES: Record<string, string> = {
  "/": "/landing/index.html",
  "/pricing": "/landing/pricing.html",
  "/security": "/landing/security.html",
  "/contact-sales": "/landing/contact-sales.html",
  "/privacy": "/landing/privacy.html",
  "/terms": "/landing/terms.html",
  "/cookies": "/landing/cookies.html",
  "/dpdp": "/landing/dpdp.html",
};

/**
 * Serves the static marketing site (public/landing): the landing page at "/", plus its security, pricing, contact-sales and legal
 * (privacy, terms, cookies, DPDP) pages. Their HTML uses root-absolute URLs, so we rewrite those requests to the
 * landing folder instead of editing the pages. Nothing else is touched.
 */
export function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const url = req.nextUrl.clone();

  const landingPage = LANDING_PAGES[pathname];
  if (landingPage) {
    url.pathname = landingPage;
    return NextResponse.rewrite(url);
  }
  if (pathname === "/_next/image") {
    // Only the landing's images (remote ringg assets, or /assets/*) go to our handler.
    // Everything else (e.g. the app's own next/image usage) keeps the built-in optimizer.
    const src = searchParams.get("url") ?? "";
    if (/^https?:\/\//i.test(src) || src.startsWith("/assets/")) {
      url.pathname = "/landing-image";
      return NextResponse.rewrite(url);
    }
  }
  if (pathname.startsWith("/_next/static/immutable/") || pathname.startsWith("/assets/")) {
    url.pathname = "/landing" + pathname;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/pricing",
    "/security",
    "/contact-sales",
    "/privacy",
    "/terms",
    "/cookies",
    "/dpdp",
    "/_next/image",
    "/_next/static/immutable/:path*",
    "/assets/:path*",
  ],
};
