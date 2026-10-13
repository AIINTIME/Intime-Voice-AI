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
  formData.append("agentId", agentId);
  const res = await fetch(`${API_BASE_URL}/api/outbound/bulk-call`, { method: "POST", body: formData });
  if (!res.ok) {
    // A 400 from an invalid-rows batch returns a structured {detail: {message, results}} body —
    // surface that message specifically instead of the raw JSON text.
    const body = await res.text();
    let message = body;
    try {
      const parsed = JSON.parse(body);
      message = parsed.detail?.message ?? parsed.detail ?? body;
    } catch {
      // body wasn't JSON — fall back to the raw text already assigned above.
    }
    throw new Error(message);
  }
  return res.json();
}
