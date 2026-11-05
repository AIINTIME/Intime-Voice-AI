import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Stand-in for the /_next/image optimizer for the static landing page in
 * public/landing (rewritten from /_next/image?url=...). Serves the original
 * file from the local copy when we have one; otherwise redirects to the
 * original URL.
 */
const LANDING_DIR = path.join(process.cwd(), "public", "landing");
const LOCAL_DIR = path.join(LANDING_DIR, "_local");
const REMOTE_ASSET_HOST = "assets.ringg.ai";

const TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

function resolveInside(base: string, rel: string) {
  const full = path.resolve(base, "." + path.posix.normalize("/" + rel));
  return full.startsWith(base + path.sep) ? full : null;
}

export async function GET(req: NextRequest) {
  const src = req.nextUrl.searchParams.get("url");
  if (!src) return new NextResponse("missing url", { status: 400 });

  let local: string | null = null;
  let remote: string | null = null;

  if (/^https?:\/\//i.test(src)) {
    const u = new URL(src);
    if (u.hostname === REMOTE_ASSET_HOST) local = resolveInside(LOCAL_DIR, u.pathname);
    remote = src;
  } else if (src.startsWith("/") && !src.startsWith("//")) {
    // Root-absolute path inside the landing site (the /assets/* rewrite target).
    local = resolveInside(LANDING_DIR, src);
  }

  if (local) {
    try {
      const body = await fs.readFile(local);
      return new NextResponse(new Uint8Array(body), {
        headers: {
          "Content-Type": TYPES[path.extname(local).toLowerCase()] ?? "application/octet-stream",
          "Cache-Control": "public, max-age=3600",
        },
      });
    } catch {
      /* fall through */
    }
  }
  if (remote) return NextResponse.redirect(remote, 307);
  return new NextResponse("not found", { status: 404 });
}
