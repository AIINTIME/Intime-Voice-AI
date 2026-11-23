import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Stand-in for the /_next/image optimizer for the static landing page in
 * public/landing (rewritten from /_next/image?url=/assets/...). Serves the
 * original file from the landing folder.
 */
const LANDING_DIR = path.join(process.cwd(), "public", "landing");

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

  if (src.startsWith("/") && !src.startsWith("//")) {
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
  return new NextResponse("not found", { status: 404 });
}
