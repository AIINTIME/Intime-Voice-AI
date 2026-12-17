import { apiRequest } from "@/lib/api/client";

export interface PhoneNumberRecord {
  id: string;
  number: string;
  label: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  /** Set once the number is in the Telephony recycle bin (DELETE /api/phone-numbers/{id}); null for an active number. */
  deletedAt: string | null;
  /** Which carrier it was bought from, e.g. "twilio"; null for a number added by hand. */
  provider: string | null;
  /** The carrier's own id for this number. Null for a number added by hand, or bought from a carrier (Vobiz) whose purchase call returns none. */
  providerRef: string | null;
  /** When it was bought through "Buy Phone Numbers"; null for a number added by hand. */
  purchasedAt: string | null;
  purchaseMonthlyFee: number | null;
  purchaseCurrency: string | null;
}

export interface PhoneNumberCreateInput {
  number: string;
  label?: string | null;
}

export interface PhoneNumberUpdateInput {
  label?: string | null;
  enabled?: boolean;
}

export function listPhoneNumbers(params: { trash?: boolean } = {}) {
  const qs = params.trash ? "?trash=true" : "";
  return apiRequest<{ numbers: PhoneNumberRecord[] }>(`/api/phone-numbers${qs}`).then((r) => r.numbers);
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

/** Takes a number out of the Telephony recycle bin. */
export function restorePhoneNumber(id: string) {
  return apiRequest<PhoneNumberRecord>(`/api/phone-numbers/${id}/restore`, { method: "POST" });
}

/** Deletes a number that is in the Telephony recycle bin for good. It cannot be undone. */
export function deletePhoneNumberPermanently(id: string) {
  return apiRequest<void>(`/api/phone-numbers/${id}/permanent`, { method: "DELETE" });
}

// ---- "Buy Phone Numbers": every enabled carrier (NUMBER_PROVIDER) is behind these endpoints ----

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
  /** Carrier keys that sell numbers here. Missing (older backend) means every carrier. */
  providers?: string[];
}

export interface AvailableNumber {
  /** Carrier key to buy from, and its display name. */
  provider: string;
  providerLabel: string;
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
  /** Months the number must be kept (and paid for) once bought. Empty means no minimum. */
  minimumCommitmentMonths?: number | null;
}

/** A number of this account that its carrier says cannot make calls yet. Only such numbers are returned. */
export interface CarrierNumberStatus {
  number: string;
  /** "verification_required" | "blocked" | "inactive" */
  state: string;
  message: string | null;
}

export interface PurchaseResult {
  number: PhoneNumberRecord;
  /** Bought and saved, but a follow-up step (attaching it to the SIP trunk) failed. */
  warning: string | null;
}

export interface ProviderError {
  provider: string;
  label: string;
  message: string;
}

export interface AvailableNumbersResult {
  numbers: AvailableNumber[];
  /** Carriers that failed this search; the other carriers' numbers are still in `numbers`. */
  errors: ProviderError[];
}

export function listNumberProviders() {
  return apiRequest<NumberProviderInfo[]>("/api/phone-numbers/providers");
}

export function getCarrierStatus() {
  return apiRequest<CarrierNumberStatus[]>("/api/phone-numbers/carrier-status");
}

export function listAvailableCountries() {
  return apiRequest<CountryOption[]>("/api/phone-numbers/available-countries");
}

export function searchAvailableNumbers(country: string, search: string) {
  const query = new URLSearchParams({ country, limit: "30" });
  if (search.trim()) query.set("search", search.trim());
  return apiRequest<AvailableNumbersResult>(`/api/phone-numbers/available?${query.toString()}`);
}

/** Buys the number from the carrier it was listed under — this spends real money. `monthlyFee`/`currency` are the
 *  price the search result showed for it, so the purchase keeps a record of what it cost (not every carrier repeats
 *  the price on the purchase call itself). */
export function purchasePhoneNumber(number: string, provider: string, monthlyFee?: number | null, currency?: string | null) {
  return apiRequest<PurchaseResult>("/api/phone-numbers/purchase", {
    method: "POST",
    body: JSON.stringify({ number, provider, monthlyFee: monthlyFee ?? undefined, currency: currency ?? undefined }),
  });
}
