import { apiRequest } from "@/lib/api/client";

export interface PhoneNumberRecord {
  id: string;
  number: string;
  label: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PhoneNumberCreateInput {
  number: string;
  label?: string | null;
}

export interface PhoneNumberUpdateInput {
  label?: string | null;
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
