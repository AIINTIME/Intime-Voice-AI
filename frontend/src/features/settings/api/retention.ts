import { ApiError, apiRequest } from "@/lib/api/client";

/** The company's retention choice (backend: routers/retention.py). One value for the whole company, not per user. */

export interface RetentionSettings {
  /** False while the database update is not applied: the card says so and cannot save. */
  available: boolean;
  /** On: a tool the company purged from its recycle bin is kept, so the Super Admin may restore it. */
  toolsConsent: boolean;
  /** Same for knowledge bases. */
  kbConsent: boolean;
  /** When each box last changed value. */
  toolsConsentUpdatedAt: string | null;
  kbConsentUpdatedAt: string | null;
  /** Only an Admin with Edit on Personalization. Everyone else sees the card read-only. */
  canChange: boolean;
}

export interface RetentionInput {
  toolsConsent: boolean;
  kbConsent: boolean;
  /** Needed when unchecking deletes purged items for good (the server answers 409 with the numbers first). */
  confirmDelete?: boolean;
}

/** What unchecking would delete for good, from the server's 409. */
export interface RetentionConfirm {
  toolsToDelete: number;
  kbToDelete: number;
}

export function getRetention(): Promise<RetentionSettings> {
  return apiRequest<RetentionSettings>("/api/settings/retention");
}

export function saveRetention(body: RetentionInput): Promise<RetentionSettings> {
  return apiRequest<RetentionSettings>("/api/settings/retention", { method: "PUT", body: JSON.stringify(body) });
}

function detailOf(error: unknown): unknown {
  if (!(error instanceof ApiError)) return null;
  try {
    return (JSON.parse(error.message) as { detail?: unknown }).detail;
  } catch {
    return null;
  }
}

/** The numbers to show in the warning, when the server asks for a confirmation. null for any other error. */
export function readConfirmRequired(error: unknown): RetentionConfirm | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = detailOf(error) as { code?: string; toolsToDelete?: number; kbToDelete?: number } | null;
  if (!detail || detail.code !== "retention_confirm_required") return null;
  return { toolsToDelete: detail.toolsToDelete ?? 0, kbToDelete: detail.kbToDelete ?? 0 };
}

/** A readable message for an error from these routes. */
export function retentionErrorMessage(error: unknown, fallback: string): string {
  const detail = detailOf(error);
  if (typeof detail === "string" && detail) return detail;
  if (error instanceof ApiError && error.status === 403) return "Only an Admin can change this.";
  return fallback;
}
