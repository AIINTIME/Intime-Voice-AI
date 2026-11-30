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
}

export function listCollections(client?: string) {
  const qs = client ? `?client=${encodeURIComponent(client)}` : "";
  return apiRequest<{ collections: KnowledgeCollectionRecord[] }>(`/api/kb/collections${qs}`);
}

export function createCollection(input: { name: string; client?: string }) {
  return apiRequest<KnowledgeCollectionRecord>("/api/kb/collections", { method: "POST", body: JSON.stringify(input) });
}

export function getCollection(id: string) {
  return apiRequest<KnowledgeCollectionDetail>(`/api/kb/collections/${id}`);
}

export function deleteCollection(id: string) {
  return apiRequest<void>(`/api/kb/collections/${id}`, { method: "DELETE" });
}

export async function uploadDocument(collectionId: string, file: File): Promise<KnowledgeDocumentRecord> {
  const formData = new FormData();
  formData.append("file", file);
  // apiUpload sends the login token. Its error carries the server's own text, which errorReason() below reads.
  return apiUpload<KnowledgeDocumentRecord>(`/api/kb/collections/${collectionId}/documents`, formData);
}

/** The server's own reason (the `detail` of an error response) from an error thrown by the calls above,
 *  so the screen can say why a delete or upload failed instead of a generic "failed". */
export function errorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  try {
    const parsed: unknown = JSON.parse(raw);
    const detail = (parsed as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string") return detail;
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
