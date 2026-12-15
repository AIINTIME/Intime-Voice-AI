import { ApiError, apiRequest } from "@/lib/api/client";

/** Admin-only: where the organization's Knowledge Base files (AWS S3) and search data (Pinecone) live (backend: routers/organization_storage.py). */

export type StorageMode = "managed" | "custom";

export interface StorageConsent {
  accepted: boolean;
  acceptedAt: string | null;
  acceptedByEmail: string | null;
  version: string | null;
}

export interface StorageSettings {
  /** null: the organization has not chosen yet. A Knowledge Base upload is refused until it does. */
  mode: StorageMode | null;
  awsRegion: string | null;
  s3Bucket: string | null;
  pineconeHost: string | null;
  pineconeIndexName: string | null;
  pineconeNamespace: string | null;
  /** Names only, never values. They are the backend's own names: "aws_access_key_id", "aws_secret_access_key", "pinecone_api_key". */
  secretFieldsSet: string[];
  /** The organization already has Knowledge Base files. */
  hasDocuments: boolean;
  consent: StorageConsent | null;
  consentVersion: string;
  consentWording: string;
}

/** The form. A blank secret keeps the saved one. */
export interface CustomStorageInput {
  awsAccessKeyId: string;
  awsSecretAccessKey: string;
  awsRegion: string;
  s3Bucket: string;
  pineconeApiKey: string;
  pineconeHost: string;
  pineconeIndexName: string;
  pineconeNamespace: string | null;
  /** Set only after the person read the warning and typed DELETE (see StorageSwitchConfirmDialog). */
  confirmDelete?: boolean;
}

/** What a change of location would do to the Knowledge Base. The server sends it (HTTP 409) and changes nothing until it is confirmed. */
export interface StorageSwitchConfirm {
  /** Only "delete_from_platform" (Managed Services to own accounts): our copies are deleted for good. Own accounts to Managed Services deletes nothing and asks nothing. */
  action: "delete_from_platform";
  collections: number;
  documents: number;
  agentLinks: number;
}

export interface ServiceCheck {
  ok: boolean;
  message: string;
}

export interface StorageTestResult {
  aws: ServiceCheck;
  pinecone: ServiceCheck;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export function getStorageSettings(): Promise<StorageSettings> {
  return apiRequest<StorageSettings>("/api/organization/storage");
}

/** Really connects to AWS and Pinecone with these details. Saves nothing. */
export function testStorage(body: CustomStorageInput): Promise<StorageTestResult> {
  return apiRequest<StorageTestResult>("/api/organization/storage/test", json("POST", body));
}

/** Tests for real, then saves only if both pass. */
export function saveCustomStorage(body: CustomStorageInput): Promise<StorageSettings> {
  return apiRequest<StorageSettings>("/api/organization/storage/custom", json("PUT", body));
}

/** Records the Admin's consent and switches to Hi & Hello Managed Services. */
export function chooseManagedStorage(confirmDelete = false): Promise<StorageSettings> {
  return apiRequest<StorageSettings>("/api/organization/storage/managed", json("POST", { accept: true, confirmDelete }));
}

/** What the organisation's OWN AWS and Pinecone still hold that the app does not show yet (read only; nothing is written to their accounts). */
export interface RestoreScan {
  collections: number;
  documents: number;
  /** Files in the own bucket that no named collection points at. Never restored, only counted. */
  unmatchedFiles: number;
  items: { id: string; name: string; documents: number }[];
}

export function scanOwnServices(): Promise<RestoreScan> {
  return apiRequest<RestoreScan>("/api/organization/storage/restore-scan");
}

/** Shows that data in the app again (our records only). Agent links are not restored. */
export function restoreFromOwnServices(): Promise<{ collections: number; documents: number }> {
  return apiRequest<{ collections: number; documents: number }>("/api/organization/storage/restore", { method: "POST" });
}

/** The numbers to show in the warning when the server asks for a confirmation. null for any other error. */
export function readSwitchConfirm(error: unknown): StorageSwitchConfirm | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  try {
    const detail = (JSON.parse(error.message) as { detail?: Partial<StorageSwitchConfirm> & { code?: string } }).detail;
    if (!detail || detail.code !== "storage_switch_confirm_required") return null;
    return {
      action: "delete_from_platform",
      collections: detail.collections ?? 0,
      documents: detail.documents ?? 0,
      agentLinks: detail.agentLinks ?? 0,
    };
  } catch {
    return null;
  }
}
