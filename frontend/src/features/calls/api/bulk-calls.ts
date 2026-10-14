import { apiRequest } from "@/lib/api/client";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface CountryOption {
  iso: string;
  name: string;
  dialCode: string;
}

export function listCountries() {
  return apiRequest<{ countries: CountryOption[] }>("/api/outbound/countries");
}

export interface BulkCallRowValidation {
  rowIndex: number;
  phone: string;
  name: string | null;
  valid: boolean;
  error: string | null;
}

export interface BulkCallValidationResponse {
  allValid: boolean;
  results: BulkCallRowValidation[];
}

export async function validateBulkCallCsv(file: File, country: string): Promise<BulkCallValidationResponse> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("country", country);
  const res = await fetch(`${API_BASE_URL}/api/outbound/bulk-validate`, { method: "POST", body: formData });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export interface BulkCallRowResult {
  rowIndex: number;
  phone: string;
  name: string | null;
  status: "placed" | "queued" | "failed";
  callId?: string;
  scheduledCallId?: string;
  error?: string;
}

export interface BulkCallResponse {
  results: BulkCallRowResult[];
}

export async function placeBulkCalls(file: File, country: string, agentId: string): Promise<BulkCallResponse> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("country", country);
  // Must match the backend's real Form(...) field name exactly — "agent_id" (snake_case), not
  // "agentId". Unlike JSON request bodies (which go through CamelModel's camelCase<->snake_case
  // alias conversion), individual multipart Form() fields are matched by literal name with no
  // translation, so a camelCase/snake_case mismatch here fails with a 422, not a clean 400.
  formData.append("agent_id", agentId);
  const res = await fetch(`${API_BASE_URL}/api/outbound/bulk-call`, { method: "POST", body: formData });
  if (!res.ok) {
    const body = await res.text();
    let message = body;
    try {
      const parsed = JSON.parse(body);
      if (typeof parsed.detail === "string") {
        // A 400 from an invalid-rows batch ({detail: {message, results}}), or a plain string detail.
        message = parsed.detail;
      } else if (parsed.detail?.message) {
        message = parsed.detail.message;
      } else if (Array.isArray(parsed.detail)) {
        // FastAPI's own 422 request-validation shape: a list of {loc, msg, type}. Join the real
        // human-readable messages instead of letting a stray object get stringified as
        // "[object Object]".
        message = parsed.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join("; ") || body;
      } else {
        message = body;
      }
    } catch {
      // body wasn't JSON — fall back to the raw text already assigned above.
    }
    throw new Error(message);
  }
  return res.json();
}
