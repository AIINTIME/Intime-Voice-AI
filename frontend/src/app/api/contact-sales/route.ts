import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

/**
 * Receives the "Contact sales" form from the static page in public/landing (contact-sales.html).
 *
 * Where the request goes:
 *  - CONTACT_SALES_WEBHOOK_URL set  -> forwarded there as JSON (Slack / CRM / Zapier / n8n ...); a failure there is reported to the visitor.
 *  - not set                        -> appended as one JSON line to .data/contact-sales.jsonl (local file, git-ignored).
 */
const FIELDS = ["firstName", "lastName", "email", "jobTitle", "company", "website", "interest", "volume", "useCase"] as const;
const MAX = { default: 200, useCase: 3000 } as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// tiny in-memory throttle: 5 submissions / 10 minutes per client (per server instance)
const hits = new Map<string, number[]>();
function throttled(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > 5;
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  // honeypot: real visitors never fill this in; pretend it worked
  if (typeof body.hp === "string" && body.hp.trim() !== "") return NextResponse.json({ ok: true });

  const record: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = typeof body[f] === "string" ? (body[f] as string).trim() : "";
    const max = f === "useCase" ? MAX.useCase : MAX.default;
    if (!v || v.length > max) return NextResponse.json({ ok: false, error: `invalid ${f}` }, { status: 400 });
    record[f] = v;
  }
  if (!EMAIL.test(record.email)) return NextResponse.json({ ok: false, error: "invalid email" }, { status: 400 });

  const client = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (throttled(client)) return NextResponse.json({ ok: false, error: "too many requests" }, { status: 429 });

  const entry = { ...record, receivedAt: new Date().toISOString(), source: "landing/contact-sales" };
  try {
    const hook = process.env.CONTACT_SALES_WEBHOOK_URL;
    if (hook) {
      const res = await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(entry) });
      if (!res.ok) throw new Error(`webhook responded ${res.status}`);
    } else {
      const dir = path.join(process.cwd(), ".data");
      await fs.mkdir(dir, { recursive: true });
      await fs.appendFile(path.join(dir, "contact-sales.jsonl"), JSON.stringify(entry) + "\n", "utf8");
    }
  } catch (err) {
    console.error("[contact-sales] could not save request:", err);
    return NextResponse.json({ ok: false, error: "could not save" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
