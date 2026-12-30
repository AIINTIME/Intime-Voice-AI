import { apiRequest, apiUpload } from "@/lib/api/client";

export type EmbeddingStatus = "synced" | "syncing";
export type DocumentStatus = "indexed" | "indexing" | "failed";

export interface KnowledgeCollectionRecord {
  id: string;
  name: string;
  client: string;
  documentCount: number;
  embeddingStatus: EmbeddingStatus;
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
  /** Set only when this record came from the recycle bin (listCollections(client, { trash: true })). */
  deletedAt?: string | null;
}

export interface KnowledgeDocumentRecord {
  id: string;
  collectionId: string;
  filename: string;
  sizeKb: number;
  indexedStatus: DocumentStatus;
  updatedAt: string;
}

export interface KnowledgeCollectionDetail extends KnowledgeCollectionRecord {
  documents: KnowledgeDocumentRecord[];
}

export interface RetrievedChunk {
  id: string;
  text: string;
  source: string;
  score: number;
  scoreType?: "exact" | "semantic";
  fields?: Record<string, unknown> | null;
  path?: string | null;
  sheet?: string | null;
  rowNumber?: number | null;
  parent?: Record<string, unknown> | null;
}

export function listCollections(client?: string, opts?: { trash?: boolean }) {
  const params = new URLSearchParams();
  if (client) params.set("client", client);
  if (opts?.trash) params.set("trash", "true");
  const qs = params.toString();
  return apiRequest<{ collections: KnowledgeCollectionRecord[] }>(`/api/kb/collections${qs ? `?${qs}` : ""}`);
}

export function createCollection(input: { name: string; client?: string }) {
  return apiRequest<KnowledgeCollectionRecord>("/api/kb/collections", { method: "POST", body: JSON.stringify(input) });
}

export function getCollection(id: string) {
  return apiRequest<KnowledgeCollectionDetail>(`/api/kb/collections/${id}`);
}

/** Moves the collection to the recycle bin — it is not removed, just hidden from the working list. */
export function deleteCollection(id: string) {
  return apiRequest<void>(`/api/kb/collections/${id}`, { method: "DELETE" });
}

/** Brings a collection back out of the recycle bin. */
export function restoreCollection(id: string) {
  return apiRequest<KnowledgeCollectionRecord>(`/api/kb/collections/${id}/restore`, { method: "POST" });
}

/** Deletes a collection from the recycle bin — still kept in the database, just no longer visible or
 *  restorable from here (see backend/app/routers/knowledge.py::purge_collection). */
export function purgeCollection(id: string) {
  return apiRequest<void>(`/api/kb/collections/${id}/purge`, { method: "DELETE" });
}

export async function uploadDocument(collectionId: string, file: File): Promise<KnowledgeDocumentRecord> {
  const formData = new FormData();
  formData.append("file", file);
  // apiUpload sends the login token. Its error carries the server's own text, which errorReason() below reads.
  return apiUpload<KnowledgeDocumentRecord>(`/api/kb/collections/${collectionId}/documents`, formData);
}

export interface KnowledgeStorageStatus {
  /** false until an Admin has chosen where files are stored (Settings > Database Setup). An upload is refused until then. */
  chosen: boolean;
  mode: "managed" | "custom" | null;
}

/** Has the organization chosen where its Knowledge Base files and search data are stored? */
export function getStorageStatus() {
  return apiRequest<KnowledgeStorageStatus>("/api/kb/storage-status");
}

export interface KnowledgeLimits {
  /** false: the platform has not switched the Knowledge Base on for this organization (no new collection, no upload). */
  enabled: boolean;
  /** false: this server has no limits table yet, nothing is capped. */
  enforced: boolean;
  maxFileSizeMb: number;
  /** null: no cap. Counted across ALL collections of the organization. */
  maxNumberOfFiles: number | null;
  filesUsed: number;
}

/** What the platform allows this organization: permission, largest file, most files in total, files used. */
export function getLimits() {
  return apiRequest<KnowledgeLimits>("/api/kb/limits");
}

/** The server's own reason (the `detail` of an error response) from an error thrown by the calls above,
 *  so the screen can say why a delete or upload failed instead of a generic "failed". */
export function errorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  try {
    const parsed: unknown = JSON.parse(raw);
    const detail = (parsed as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string") return detail;
    const message = (detail as { message?: unknown } | null)?.message; // a structured refusal such as storage_not_chosen
    if (typeof message === "string") return message;
  } catch {
    // not JSON: show the text as it is
  }
  return raw.length > 200 ? `${raw.slice(0, 200)}…` : raw;
}

export function deleteDocument(documentId: string) {
  return apiRequest<void>(`/api/kb/documents/${documentId}`, { method: "DELETE" });
}

export function retrieveChunks(collectionId: string, query: string, topK = 5) {
  return apiRequest<{ results: RetrievedChunk[] }>(`/api/kb/collections/${collectionId}/retrieve`, {
    method: "POST",
    body: JSON.stringify({ query, topK }),
  });
}

export function retrieveStructured(collectionId: string, input: {
  mode: "structured" | "combined";
  filters: Record<string, unknown>;
  query?: string;
  topK?: number;
}) {
  return apiRequest<{ results: RetrievedChunk[] }>(`/api/kb/collections/${collectionId}/retrieve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getKnowledgeSchema(collectionId: string) {
  return apiRequest<{ fields: string[] }>(`/api/kb/collections/${collectionId}/schema`);
}
