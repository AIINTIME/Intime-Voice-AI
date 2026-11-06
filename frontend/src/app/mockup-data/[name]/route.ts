import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

/**
 * Serves the JSON files in "Mockup Data/landing" to the static marketing pages in public/landing
 * (they can't import from outside public/). Read-only; only plain file names are accepted.
 */
const DIR = path.join(process.cwd(), "Mockup Data", "landing");

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-z0-9-]+$/.test(name)) return new NextResponse("not found", { status: 404 });
  try {
    const body = await fs.readFile(path.join(DIR, `${name}.json`), "utf8");
    return new NextResponse(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-cache" } });
  } catch {
    return new NextResponse("not found", { status: 404 });
  }
}
