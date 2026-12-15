import { ApiError, apiRequest } from "@/lib/api/client";

/** Settings > Recycle Bin (backend: routers/recycle_bin.py). One choice per company, per kind: does deleting an
 * agent, a telephony number, a tool, a knowledge base or a contact go to the company's own recycle bin at all, or
 * happen for good right away? Default on for every kind. Not the same thing as Retention (Settings >
 * Personalization): that decides whether the Super Admin keeps a hidden copy once the company empties its own
 * recycle bin; this decides whether there is a recycle bin stage at all. */

export const RECYCLE_BIN_KINDS = ["agent", "telephony", "tools", "kb", "contact"] as const;
export type RecycleBinKind = (typeof RECYCLE_BIN_KINDS)[number];

export const RECYCLE_BIN_KIND_LABEL: Record<RecycleBinKind, string> = {
  agent: "Agents",
  telephony: "Telephony numbers",
  tools: "Tools",
  kb: "Knowledge bases",
  contact: "Contacts",
};

export interface RecycleBinKindSettings {
  enabled: boolean;
  updatedAt: string | null;
}

export interface RecycleBinSettings {
  /** False while the database update is not applied: the page says so and cannot save. */
  available: boolean;
  /** Only an Admin with Edit on Data Compliance. Everyone else sees the page read-only. */
  canChange: boolean;
  agent: RecycleBinKindSettings;
  telephony: RecycleBinKindSettings;
  tools: RecycleBinKindSettings;
  kb: RecycleBinKindSettings;
  contact: RecycleBinKindSettings;
}

export type RecycleBinInput = Record<RecycleBinKind, boolean> & { confirm?: boolean };

/** What turning a kind off would delete for good, from the server's 409 — one count per kind that is actually
 * turning off with something in its bin. A kind missing from this object has nothing to lose. */
export type RecycleBinToDelete = Partial<Record<RecycleBinKind, number>>;

export function getRecycleBin(): Promise<RecycleBinSettings> {
  return apiRequest<RecycleBinSettings>("/api/settings/recycle-bin");
}

export function saveRecycleBin(body: RecycleBinInput): Promise<RecycleBinSettings> {
  return apiRequest<RecycleBinSettings>("/api/settings/recycle-bin", { method: "PUT", body: JSON.stringify(body) });
}

function detailOf(error: unknown): unknown {
  if (!(error instanceof ApiError)) return null;
  try {
    return (JSON.parse(error.message) as { detail?: unknown }).detail;
  } catch {
    return null;
  }
}

/** The counts to show in the warning, when the server asks for a confirmation. null for any other error. */
export function readConfirmRequired(error: unknown): RecycleBinToDelete | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = detailOf(error) as { code?: string; toDelete?: RecycleBinToDelete } | null;
  if (!detail || detail.code !== "recycle_bin_confirm_required") return null;
  return detail.toDelete ?? {};
}

/** A readable message for an error from these routes. The 409 body carries an object: read its message. */
export function recycleBinErrorMessage(error: unknown, fallback: string): string {
  const detail = detailOf(error);
  if (typeof detail === "string" && detail) return detail;
  if (detail && typeof detail === "object" && typeof (detail as { message?: unknown }).message === "string") return (detail as { message: string }).message;
  if (error instanceof ApiError && error.status === 403) return "Only an Admin can change this.";
  return fallback;
}
