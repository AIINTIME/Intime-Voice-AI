import { apiDownload, apiRequest, apiUpload } from "@/lib/api/client";
import type { TicketCategory, TicketPriority, TicketStatus } from "@mock/support/support";

/** Same limits the backend enforces (services/support_tickets.py) — checked here too so people get an
 *  instant message instead of waiting for an upload to be refused. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "pdf", "txt", "log", "csv", "json", "zip", "docx", "xlsx"];

export interface TicketAttachment {
  id: string;
  commentId: string | null;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface TicketComment {
  id: string;
  author: string;
  body: string;
  isInternalNote: boolean;
  /** tenant = written in this app, support = the platform's Super Admin team. */
  senderType?: "tenant" | "support";
  createdAt: string;
  attachments: TicketAttachment[];
}

export interface TicketEvent {
  id: string;
  actor: string;
  /** created | status | priority | category | assignee | comment | note | attachment */
  kind: string;
  fromValue: string | null;
  toValue: string | null;
  actorType?: "tenant" | "support";
  createdAt: string;
}

export interface TicketSummary {
  id: string;
  number: number;
  subject: string;
  client: string | null;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  reportedBy: string;
  assignedTo: string | null;
  relatedCallId: string | null;
  relatedAgentId: string | null;
  createdByType: "staff" | "client";
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  lastMessageAt?: string | null;
  commentCount: number;
  attachmentCount: number;
}

export interface TicketDetail extends TicketSummary {
  description: string;
  attachments: TicketAttachment[];
  comments: TicketComment[];
  events: TicketEvent[];
}

export interface TicketStats {
  openTickets: number;
  urgentOverdue: number;
  resolvedThisWeek: number;
  avgResolutionHours: number | null;
}

export interface TicketListResponse {
  tickets: TicketSummary[];
  stats: TicketStats;
  clients: string[];
  assignees: string[];
}

export interface TicketFilters {
  status?: string;
  priority?: string;
  client?: string;
  assignee?: string;
  q?: string;
}

export function listTickets(filters: TicketFilters = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== "all") query.set(key, value);
  }
  const qs = query.toString();
  return apiRequest<TicketListResponse>(`/api/support/tickets${qs ? `?${qs}` : ""}`);
}

export function getTicket(id: string) {
  return apiRequest<TicketDetail>(`/api/support/tickets/${id}`);
}

export interface NewTicketInput {
  subject: string;
  description: string;
  client: string | null;
  category: TicketCategory;
  priority: TicketPriority;
  reportedBy: string;
  relatedCallId?: string | null;
  relatedAgentId?: string | null;
  createdBy?: string;
}

export function createTicket(input: NewTicketInput) {
  return apiRequest<TicketDetail>("/api/support/tickets", { method: "POST", body: JSON.stringify(input) });
}

export function updateTicket(
  id: string,
  patch: { status?: TicketStatus; priority?: TicketPriority; category?: TicketCategory; assignedTo?: string; clearAssignee?: boolean; updatedBy?: string }
) {
  return apiRequest<TicketDetail>(`/api/support/tickets/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export function addComment(id: string, input: { body: string; isInternalNote: boolean; author?: string }) {
  return apiRequest<TicketDetail>(`/api/support/tickets/${id}/comments`, { method: "POST", body: JSON.stringify(input) });
}

/** All-or-nothing on the server: if any file is refused, none is stored. */
export function uploadAttachments(id: string, files: File[], options: { commentId?: string; uploadedBy?: string } = {}) {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  if (options.commentId) form.append("comment_id", options.commentId);
  if (options.uploadedBy) form.append("uploaded_by", options.uploadedBy);
  return apiUpload<TicketDetail>(`/api/support/tickets/${id}/attachments`, form);
}

/** Opens or downloads an attachment. A plain link cannot carry the login token, so this asks the server first: a stored S3 file
 *  comes back as a short-lived link (opened in a new tab); a file kept on the server itself is downloaded with the token. */
export async function openAttachment(attachmentId: string, filename: string): Promise<void> {
  const { url } = await apiRequest<{ url: string | null }>(`/api/support/attachments/${attachmentId}/link`);
  if (url) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await apiDownload(`/api/support/attachments/${attachmentId}`, filename);
}

/** Client-side pre-check for a picked file; returns a message, or null when it is fine. */
export function checkFile(file: File, alreadyBytes: number): string | null {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(ext)) return `"${file.name}": this file type isn't allowed (${ALLOWED_ATTACHMENT_EXTENSIONS.join(", ")}).`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (alreadyBytes + file.size > MAX_ATTACHMENT_BYTES) return `Attachments are limited to ${MAX_ATTACHMENT_BYTES / (1024 * 1024)}MB in total.`;
  return null;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
