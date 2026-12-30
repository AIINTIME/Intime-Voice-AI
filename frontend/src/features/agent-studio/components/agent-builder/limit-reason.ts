import { ApiError } from "@/lib/api/client";

/** The server's own message when it refused a request because of the company's agent or version limit, or because the live version
 *  cannot be deleted (409 with a `code`). Null for any other error, so the caller keeps its own text. */
export function limitReason(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  try {
    const body = JSON.parse(err.message) as { detail?: { code?: unknown; message?: unknown } | string };
    const detail = body.detail;
    if (detail && typeof detail === "object" && typeof detail.message === "string") {
      if (detail.code === "agent_limit_reached" || detail.code === "version_limit_reached" || detail.code === "version_list_changed" || detail.code === "live_version_protected") return detail.message;
    }
  } catch {
    // not JSON: not one of ours
  }
  return null;
}
