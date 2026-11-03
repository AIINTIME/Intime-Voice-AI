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

// ---- "Buy Phone Numbers": whichever carrier the admin has chosen is behind these endpoints ----

export interface NumberProviderInfo {
  key: string;
  label: string;
  configured: boolean;
  /** Backend settings still unset when `configured` is false. */
  missing: string[];
}

export interface CountryOption {
  code: string;
  name: string;
}

export interface AvailableNumber {
  number: string;
  country: string;
  region: string | null;
  locality: string | null;
  numberType: string | null;
  monthlyFee: number | null;
  setupFee: number | null;
  currency: string | null;
  /** The carrier needs an address/identity on file before this number activates. */
  needsVerification: boolean;
}

export interface PurchaseResult {
  number: PhoneNumberRecord;
  /** Bought and saved, but a follow-up step (attaching it to the SIP trunk) failed. */
  warning: string | null;
}

export function getNumberProvider() {
  return apiRequest<NumberProviderInfo>("/api/phone-numbers/provider");
}

export function listAvailableCountries() {
  return apiRequest<CountryOption[]>("/api/phone-numbers/available-countries");
}

export function searchAvailableNumbers(country: string, search: string) {
  const query = new URLSearchParams({ country, limit: "30" });
  if (search.trim()) query.set("search", search.trim());
  return apiRequest<AvailableNumber[]>(`/api/phone-numbers/available?${query.toString()}`);
}

/** Buys the number from the active carrier — this spends real money. */
export function purchasePhoneNumber(number: string) {
  return apiRequest<PurchaseResult>("/api/phone-numbers/purchase", { method: "POST", body: JSON.stringify({ number }) });
}
