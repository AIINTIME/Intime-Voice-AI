import { NextResponse, type NextRequest } from "next/server";
import { APP_URL, SITE_URL, hostKind, isAppPath } from "@/lib/hosts";
import { LANDING_PAGES, LANDING_PATH_BY_FILE } from "@/lib/landing-pages";

/**
 * Host routing for the one Next.js app that serves two sites (see lib/hosts.ts):
 *
 *  - website host (hiandhello.ai): the public pages from public/landing. Product URLs (/login, /dashboard, ...) redirect to the app host.
 *  - app host (app.hiandhello.ai): the product. Website URLs (/pricing, /privacy, ...) redirect to the website; "/" goes to the dashboard
 *    (which sends signed-out people to /login). Every response is marked noindex and robots.txt disallows everything.
 *  - any other host (localhost, an IP, a preview URL) or split mode off: both sites are served side by side, as in local development.
 *
 * The website's HTML uses root-absolute URLs (/assets/..., /_next/static/immutable/...), so those requests are rewritten into the landing
 * folder instead of editing the pages. The page HTML itself comes from the /landing-html route, which fills in host-specific links.
 */
const NOINDEX = "noindex, nofollow";
/** Only the product is installable (PWA): the website host has no manifest, service worker or offline page. */
const APP_ONLY_FILES = new Set(["/manifest.webmanifest", "/sw.js", "/offline.html"]);

function withNoIndex(res: NextResponse) {
  res.headers.set("X-Robots-Tag", NOINDEX);
  return res;
}

export function proxy(req: NextRequest) {
  const { pathname, search, searchParams } = req.nextUrl;
  const kind = hostKind(req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  const url = req.nextUrl.clone();
  // Where this request's own site lives. Redirects must not depend on the Host the Node server sees (behind nginx it is internal).
  const origin = kind === "marketing" ? SITE_URL : kind === "app" ? APP_URL : req.nextUrl.origin;
  const mark = (res: NextResponse) => (kind === "app" ? withNoIndex(res) : res);

  // internal route: only ever reached through the rewrites below
  if (pathname.startsWith("/landing-html/") || pathname === "/landing-image" || pathname === "/app-robots") {
    return new NextResponse("Not found", { status: 404 });
  }
  // the raw files are served under their clean URLs instead (one URL per page, no duplicates)
  if (pathname.startsWith("/landing/") && pathname.endsWith(".html")) {
    const clean = LANDING_PATH_BY_FILE[pathname.slice("/landing/".length, -".html".length)];
    if (clean) {
      return NextResponse.redirect(`${origin}${clean}`, 308);
    }
  }

  if (kind === "marketing" && APP_ONLY_FILES.has(pathname)) return new NextResponse("Not found", { status: 404 });

  if (kind === "marketing" && isAppPath(pathname)) {
    return NextResponse.redirect(`${APP_URL}${pathname}${search}`, 308);
  }

  if (kind === "app") {
    if (pathname === "/robots.txt") {
      url.pathname = "/app-robots";
      return withNoIndex(NextResponse.rewrite(url));
    }
    if (pathname === "/sitemap.xml") return withNoIndex(new NextResponse("Not found", { status: 404 }));
    if (pathname === "/") return withNoIndex(NextResponse.redirect(`${APP_URL}/dashboard`, 307));
    if (Object.hasOwn(LANDING_PAGES, pathname)) {
      return withNoIndex(NextResponse.redirect(`${SITE_URL}${pathname}${search}`, 308));
    }
  }

  // A link inherited from the original site's navbar. There is no demo-booking page; the sales form is a public page, so it lives on the website host.
  if (pathname === "/book-a-demo") {
    return NextResponse.redirect(`${kind === "dev" ? origin : SITE_URL}/contact-sales`, 308);
  }

  if (kind !== "app") {
    const page = LANDING_PAGES[pathname];
    if (page) {
      url.pathname = `/landing-html/${page}`;
      return NextResponse.rewrite(url);
    }
    if (pathname === "/_next/image") {
      // Only the landing's own images (/assets/*) go to our handler; the app's next/image usage keeps the built-in optimizer.
      const src = searchParams.get("url") ?? "";
      if (src.startsWith("/assets/")) {
        url.pathname = "/landing-image";
        return NextResponse.rewrite(url);
      }
    }
    if (pathname.startsWith("/_next/static/immutable/") || pathname.startsWith("/assets/")) {
      url.pathname = "/landing" + pathname;
      return NextResponse.rewrite(url);
    }
  }
  return mark(NextResponse.next());
}

export const config = {
  // Everything except the app's own build output, API routes and fonts/brand files. (The website's immutable chunks stay in.)
  matcher: ["/((?!api/|_next/static/(?!immutable/)|_next/webpack-hmr|favicon\\.ico|brand/|fonts/).*)"],
};
