import { apiRequest } from "@/lib/api/client";

export interface PhoneNumberRecord {
  id: string;
  number: string;
  label: string | null;
  agentId: string | null;
  agentName: string | null;
  enabled: boolean;
  /** True once this number has real LiveKit SIP resources behind it (an agent is assigned and
   *  provisioning succeeded) — not just "a row exists". */
  provisioned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PhoneNumberCreateInput {
  number: string;
  label?: string | null;
  agentId?: string | null;
}

export interface PhoneNumberUpdateInput {
  label?: string | null;
  agentId?: string | null;
  enabled?: boolean;
}

export function listPhoneNumbers() {
  return apiRequest<{ numbers: PhoneNumberRecord[] }>("/api/phone-numbers").then((r) => r.numbers);
}

export function createPhoneNumber(input: PhoneNumberCreateInput) {
  return apiRequest<PhoneNumberRecord>("/api/phone-numbers", { method: "POST", body: JSON.stringify(input) });
}

export function updatePhoneNumber(id: string, input: PhoneNumberUpdateInput) {
  return apiRequest<PhoneNumberRecord>(`/api/phone-numbers/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deletePhoneNumber(id: string) {
  return apiRequest<void>(`/api/phone-numbers/${id}`, { method: "DELETE" });
}
