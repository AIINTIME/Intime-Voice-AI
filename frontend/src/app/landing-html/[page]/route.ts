import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { APP_URL, SITE_URL, hostKind } from "@/lib/hosts";
import { LANDING_PATH_BY_FILE } from "@/lib/landing-pages";

/**
 * Serves the public website's static pages (public/landing/*.html), with the host-specific parts filled in at request time:
 *  - links to the product (/login, /signup, /dashboard, /logout) become absolute links to the app host (split mode only);
 *  - the canonical / Open Graph URLs follow NEXT_PUBLIC_SITE_URL (staging and local checks stay self-consistent);
 *  - window.__HH and the hosts helper (public/landing/assets/hi-hello-hosts.js) are injected for the page's own scripts.
 * The proxy rewrites each clean URL (/, /pricing, ...) here; the route is not meant to be opened directly (the proxy 404s that).
 */
const LANDING_DIR = path.join(process.cwd(), "public", "landing");
const PROD_SITE = "https://hiandhello.ai";
const APP_LINK = /(href=")(\/(?:login|logout|signup|dashboard|coming-soon)(?=["?#\/]))/g;
// The React payload in index.html is length-prefixed: editing text inside it would corrupt it, so it is left untouched.
const FLIGHT = /<script>self\.__next_f\.push\([\s\S]*?\)<\/script>/g;

let helper: string | null = null;
async function helperSource() {
  if (helper === null || process.env.NODE_ENV !== "production") {
    helper = await fs.readFile(path.join(LANDING_DIR, "assets", "hi-hello-hosts.js"), "utf-8");
  }
  return helper;
}

function transform(html: string, helperJs: string, split: boolean) {
  const parts: string[] = [];
  let last = 0;
  for (const m of html.matchAll(FLIGHT)) {
    parts.push(editable(html.slice(last, m.index), split), m[0]);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(editable(html.slice(last), split));
  const out = parts.join("");
  const config = `<script>window.__HH=${JSON.stringify({ app: split ? APP_URL : "", site: split ? SITE_URL : "" })};</script><script>${helperJs}</script>`;
  return out.replace(/<head[^>]*>/, (tag) => tag + config);
}

function editable(chunk: string, split: boolean) {
  let s = chunk;
  if (!split) return s;
  s = s.replace(APP_LINK, (_m, attr: string, p: string) => attr + APP_URL + p);
  if (SITE_URL !== PROD_SITE) s = s.split(PROD_SITE).join(SITE_URL);
  return s;
}

export async function GET(req: Request, ctx: { params: Promise<{ page: string }> }) {
  const { page } = await ctx.params;
  if (!Object.hasOwn(LANDING_PATH_BY_FILE, page)) return new NextResponse("Not found", { status: 404 });
  try {
    const html = await fs.readFile(path.join(LANDING_DIR, `${page}.html`), "utf-8");
    // Only the real website/app hosts get absolute links. localhost, IPs and previews keep everything relative, as in plain local development.
    const split = hostKind(req.headers.get("x-forwarded-host") ?? req.headers.get("host")) !== "dev";
    return new NextResponse(transform(html, await helperSource(), split), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": process.env.NODE_ENV === "production" ? "public, max-age=60, stale-while-revalidate=300" : "no-store",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
