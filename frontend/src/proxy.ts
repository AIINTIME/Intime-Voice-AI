import { NextResponse, type NextRequest } from "next/server";

/**
 * Serves the static marketing landing page (public/landing) at "/", its pricing page at "/pricing" and its contact-sales page at "/contact-sales".
 * Its HTML uses root-absolute URLs, so we rewrite those requests to the
 * landing folder instead of editing the page. Nothing else is touched.
 */
export function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const url = req.nextUrl.clone();

  if (pathname === "/") {
    url.pathname = "/landing/index.html";
    return NextResponse.rewrite(url);
  }
  if (pathname === "/pricing") {
    url.pathname = "/landing/pricing.html";
    return NextResponse.rewrite(url);
  }
  if (pathname === "/contact-sales") {
    url.pathname = "/landing/contact-sales.html";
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
  matcher: ["/", "/pricing", "/contact-sales", "/_next/image", "/_next/static/immutable/:path*", "/assets/:path*"],
};
