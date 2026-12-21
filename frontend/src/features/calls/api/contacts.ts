import { apiRequest } from "@/lib/api/client";

export type DndStatus = "clear" | "flagged";
export type ConsentStatus = "captured" | "pending";

export interface Contact {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  source: string | null;
  tags: string[];
  dndStatus: DndStatus;
  consentStatus: ConsentStatus;
  consentCapturedAt: string | null;
  client: string | null;
  createdAt: string;
  updatedAt: string;
  lastCallAt: string | null;
  lastCallDisposition: string | null;
  /** Set once the contact is in the Recycle bin (DELETE /api/contacts/{id}); null for an active contact. */
  deletedAt: string | null;
}

export interface ContactListResponse {
  contacts: Contact[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ContactListParams {
  search?: string;
  tag?: string;
  client?: string;
  /** The Contacts recycle bin: soft-deleted contacts instead of active ones. */
  trash?: boolean;
  page?: number;
  pageSize?: number;
}

export function listContacts(params: ContactListParams = {}): Promise<ContactListResponse> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.tag) query.set("tag", params.tag);
  if (params.client) query.set("client", params.client);
  if (params.trash) query.set("trash", "true");
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("page_size", String(params.pageSize));

  const qs = query.toString();
  return apiRequest<ContactListResponse>(`/api/contacts${qs ? `?${qs}` : ""}`);
}

export function getContact(id: string) {
  return apiRequest<Contact & { calls: unknown[] }>(`/api/contacts/${id}`);
}

export interface ContactInput {
  name: string;
  phone: string;
  email?: string;
  source?: string;
  tags?: string[];
  dndStatus?: DndStatus;
  consentStatus?: ConsentStatus;
  client?: string;
}

export function createContact(input: ContactInput) {
  return apiRequest<Contact>("/api/contacts", { method: "POST", body: JSON.stringify(input) });
}

export function updateContact(id: string, input: Partial<ContactInput>) {
  return apiRequest<Contact>(`/api/contacts/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deleteContact(id: string, reason?: string) {
  return apiRequest<void>(`/api/contacts/${id}`, { method: "DELETE", body: JSON.stringify({ reason }) });
}

/** Takes a contact out of the Recycle bin. */
export function restoreContact(id: string) {
  return apiRequest<Contact>(`/api/contacts/${id}/restore`, { method: "POST" });
}

/** Deletes a contact that is in the Recycle bin for good. It cannot be undone. Its calls and scheduled calls stay
 * and show "Deleted contact". */
export function deleteContactPermanently(id: string) {
  return apiRequest<void>(`/api/contacts/${id}/permanent`, { method: "DELETE" });
}
