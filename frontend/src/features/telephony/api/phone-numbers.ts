import { apiRequest } from "@/lib/api/client";

export type PhoneNumberCallType = "inbound" | "outbound" | "both";

export interface PhoneNumberRecord {
  id: string;
  number: string;
  label: string | null;
  agentId: string | null;
  agentName: string | null;
  enabled: boolean;
  /** "inbound": rings into the assigned agent. "outbound": no inbound routing at all — used as
   *  the assigned agent's real Caller ID when it places outbound calls. "both": does both. */
  callType: PhoneNumberCallType;
  /** True once this number has real LiveKit SIP resources behind it (an agent is assigned and
   *  provisioning succeeded) — not just "a row exists". Only ever true for "inbound"/"both". */
  provisioned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PhoneNumberCreateInput {
  number: string;
  label?: string | null;
  agentId?: string | null;
  callType?: PhoneNumberCallType;
}

export interface PhoneNumberUpdateInput {
  label?: string | null;
  agentId?: string | null;
  enabled?: boolean;
  callType?: PhoneNumberCallType;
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
