import { API_BASE_URL } from "@/lib/api/base-url";
import { ApiError, apiRequest, authFetch } from "@/lib/api/client";

/**
 * Account > Audit Logs: the company's own application audit log (backend/app/routers/audit_logs.py), Admin only.
 * Rows are append-only and hash-chained; `verifyAuditLog` asks the database to walk the chain. Stored IP addresses are
 * already masked by the server (the network, never the full address).
 */

export type AuditOutcome = "success" | "refused" | "failure";

export interface AuditEntry {
  id: string;
  seq: number;
  occurredAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  actorType: string;
  /** Dotted, lower case: "retention.changed". The first part is the category. */
  action: string;
  category: string;
  outcome: AuditOutcome;
  reason: string | null;
  entityType: string | null;
  entityId: string | null;
  /** Field names and non-secret before and after values. */
  details: Record<string, unknown> | null;
  sourceIp: string | null;
  userAgent: string | null;
  requestId: string | null;
  /** "PUT /api/settings/retention": the method and the route template. */
  route: string | null;
  rowHash: string;
}

export interface AuditFilters {
  actor?: string;
  category?: string;
  outcome?: string;
  search?: string;
  /** ISO date-times. */
  from?: string;
  to?: string;
}

export interface AuditFilterOptions {
  categories: string[];
  outcomes: AuditOutcome[];
  actors: { userId: string; email: string | null }[];
}

export interface AuditVerifyResult {
  ok: boolean;
  checked: number;
  headSeq: number | null;
  headHash: string | null;
  firstBadSeq: number | null;
  reason: string | null;
}

function query(filters: AuditFilters, extra: Record<string, string | number | undefined> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...extra })) {
    if (value !== undefined && value !== "") params.set(key === "beforeSeq" ? "before_seq" : key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function listAuditLog(filters: AuditFilters, beforeSeq?: number, limit = 50) {
  return apiRequest<{ entries: AuditEntry[]; nextBeforeSeq: number | null }>(`/api/audit-logs${query(filters, { beforeSeq, limit })}`);
}

export function getAuditFilterOptions() {
  return apiRequest<AuditFilterOptions>("/api/audit-logs/filters");
}

export function verifyAuditLog() {
  return apiRequest<AuditVerifyResult>("/api/audit-logs/verify");
}

/** Downloads the filtered log as a CSV file (the server stops at 10,000 rows and says so). Returns true when it was cut. */
export async function downloadAuditCsv(filters: AuditFilters): Promise<boolean> {
  const res = await authFetch(`${API_BASE_URL}/api/audit-logs/export${query(filters)}`);
  if (!res.ok) throw new ApiError(res.status, (await res.text()) || res.statusText);
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "audit-log.csv";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return res.headers.get("x-rows-truncated") === "true";
}
