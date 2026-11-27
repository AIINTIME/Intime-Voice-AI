import { apiRequest } from "@/lib/api/client";

/** Admin-only: where the organization's Knowledge Base files (AWS S3) and search data (Pinecone) live (backend: routers/organization_storage.py). */

export type StorageMode = "managed" | "custom";

export interface StorageConsent {
  accepted: boolean;
  acceptedAt: string | null;
  acceptedByEmail: string | null;
  version: string | null;
}

export interface StorageSettings {
  /** False while the server switch is off: the screen is a preview and the server refuses changes. */
  enabled: boolean;
  /** null: nothing chosen yet, the platform storage is in use. */
  mode: StorageMode | null;
  awsRegion: string | null;
  s3Bucket: string | null;
  pineconeHost: string | null;
  pineconeIndexName: string | null;
  pineconeNamespace: string | null;
  /** Names only, never values. They are the backend's own names: "aws_access_key_id", "aws_secret_access_key", "pinecone_api_key". */
  secretFieldsSet: string[];
  /** The organization already has Knowledge Base files, so the location cannot change. */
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
export function chooseManagedStorage(): Promise<StorageSettings> {
  return apiRequest<StorageSettings>("/api/organization/storage/managed", json("POST", { accept: true }));
}
