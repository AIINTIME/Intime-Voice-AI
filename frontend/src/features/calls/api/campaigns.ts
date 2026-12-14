import { apiDownload, apiRequest, apiUpload } from "@/lib/api/client";

export type CampaignStatus = "draft" | "scheduled" | "running" | "paused" | "completed" | "stopped";
export type CampaignContactStatus = "pending" | "dialing" | "completed" | "failed" | "skipped";

export const campaignStatusLabel: Record<CampaignStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  running: "Running",
  paused: "Paused",
  completed: "Completed",
  stopped: "Stopped",
};

export const campaignStatusTone: Record<CampaignStatus, "success" | "warning" | "danger" | "neutral" | "info"> = {
  draft: "neutral",
  scheduled: "info",
  running: "success",
  paused: "warning",
  completed: "neutral",
  stopped: "danger",
};

export const contactStatusLabel: Record<CampaignContactStatus, string> = {
  pending: "Waiting",
  dialing: "Calling",
  completed: "Reached",
  failed: "Not reached",
  skipped: "Skipped",
};

export const contactStatusTone: Record<CampaignContactStatus, "success" | "warning" | "danger" | "neutral" | "info"> = {
  pending: "neutral",
  dialing: "info",
  completed: "success",
  failed: "danger",
  skipped: "warning",
};

export const skipReasonLabel: Record<string, string> = {
  dnd: "Marked Do-Not-Disturb",
  no_consent: "No consent captured",
  no_phone: "No phone number",
  deleted: "Contact deleted",
  campaign_stopped: "Campaign stopped",
};

export const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export interface CampaignCounters {
  total: number;
  pending: number;
  dialing: number;
  completed: number;
  failed: number;
  skipped: number;
  attempted: number;
  dialAttempts: number;
  progressPct: number;
  connectRatePct: number;
}

export interface Campaign {
  id: string;
  name: string;
  /** Null once the agent was deleted for good: agentName then reads "Deleted agent". */
  agentId: string | null;
  agentName: string | null;
  status: CampaignStatus;
  client: string | null;
  /** "contacts" = picked from saved Contacts; "csv" = uploaded people kept only inside this campaign. */
  audienceSource: "contacts" | "csv";
  audienceTags: string[];
  skipDnd: boolean;
  requireConsent: boolean;
  startAt: string | null;
  windowDays: string[];
  windowStart: string;
  windowEnd: string;
  timezone: string;
  maxConcurrency: number;
  maxAttempts: number;
  retryDelayMinutes: number;
  /** Off unless a person turns it on. Hot and warm leads are then called again by the campaign. */
  autoFollowUp: boolean;
  followUpDelayHours: number;
  maxFollowUps: number;
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  windowOpenNow: boolean;
  counters: CampaignCounters;
}

export interface CampaignOptions {
  clients: string[];
  tags: string[];
  maxConcurrency: number;
  earliestHour: number;
  latestHour: number;
}

export interface AudiencePreview {
  matching: number;
  dialable: number;
  duplicates: number;
  skipped: { dnd: number; noConsent: number; noPhone: number };
}

export interface CampaignContact {
  id: string;
  contactId: string | null;
  name: string;
  phone: string;
  email: string | null;
  tags: string[];
  status: CampaignContactStatus;
  attempts: number;
  lastAttemptAt: string | null;
  lastCallId: string | null;
  lastDisposition: string | null;
  skipReason: string | null;
}

export interface CsvRow {
  name: string | null;
  phone: string;
  email: string | null;
  tags: string[];
  /** Preview only: this number matches a saved Do-Not-Disturb contact. */
  dnd?: boolean;
}

export interface CsvPreview {
  totalRows: number;
  rows: CsvRow[];
  invalid: { row: number; phone: string | null; error: string }[];
  duplicates: number;
  dndMatches: number;
  tags: string[];
}

export interface NewCampaignInput {
  name: string;
  agentId: string;
  client: string | null;
  audienceSource?: "contacts" | "csv";
  csvRows?: CsvRow[];
  csvCountry?: string;
  audienceTags: string[];
  skipDnd: boolean;
  requireConsent: boolean;
  windowDays: string[];
  windowStart: string;
  windowEnd: string;
  timezone: string;
  maxConcurrency: number;
  maxAttempts: number;
  retryDelayMinutes: number;
  autoFollowUp?: boolean;
  followUpDelayHours?: number;
  maxFollowUps?: number;
  createdBy?: string;
}

export type CampaignPatch = Partial<
  Pick<
    NewCampaignInput,
    "name" | "windowDays" | "windowStart" | "windowEnd" | "timezone" | "maxConcurrency" | "maxAttempts" | "retryDelayMinutes" | "autoFollowUp" | "followUpDelayHours" | "maxFollowUps"
  >
>;

const base = "/api/campaigns";

export function listCampaigns() {
  return apiRequest<{ campaigns: Campaign[] }>(base);
}

export function getCampaign(id: string) {
  return apiRequest<Campaign>(`${base}/${id}`);
}

export function getCampaignOptions() {
  return apiRequest<CampaignOptions>(`${base}/options`);
}

export function previewAudience(input: { client: string | null; audienceTags: string[]; skipDnd: boolean; requireConsent: boolean }) {
  return apiRequest<AudiencePreview>(`${base}/preview-audience`, { method: "POST", body: JSON.stringify(input) });
}

/** Checks an uploaded CSV. Saves nothing: the people only become part of a campaign when it is created. */
export function previewCsv(file: File, country: string) {
  const form = new FormData();
  form.append("file", file);
  form.append("country", country);
  return apiUpload<CsvPreview>(`${base}/csv-preview`, form);
}

export function createCampaign(input: NewCampaignInput) {
  return apiRequest<Campaign>(base, { method: "POST", body: JSON.stringify(input) });
}

export function updateCampaign(id: string, patch: CampaignPatch) {
  return apiRequest<Campaign>(`${base}/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

/** Builds the contact list and starts now, or schedules for a future `startAt` (ISO string). */
export function startCampaign(id: string, startAt?: string | null) {
  return apiRequest<Campaign>(`${base}/${id}/start`, { method: "POST", body: JSON.stringify({ startAt: startAt ?? null }) });
}

/** Only a campaign that is not dialing can be deleted; a running/paused/scheduled one must be stopped first. */
export function canDelete(status: CampaignStatus) {
  return status === "draft" || status === "completed" || status === "stopped";
}

export function deleteCampaign(id: string) {
  return apiRequest<void>(`${base}/${id}`, { method: "DELETE" });
}

export function pauseCampaign(id: string) {
  return apiRequest<Campaign>(`${base}/${id}/pause`, { method: "POST" });
}

export function resumeCampaign(id: string) {
  return apiRequest<Campaign>(`${base}/${id}/resume`, { method: "POST" });
}

export function stopCampaign(id: string) {
  return apiRequest<Campaign>(`${base}/${id}/stop`, { method: "POST" });
}

export function listCampaignContacts(id: string, params: { status?: string; q?: string; limit?: number; offset?: number } = {}) {
  const query = new URLSearchParams();
  if (params.status && params.status !== "all") query.set("status", params.status);
  if (params.q) query.set("q", params.q);
  if (params.limit) query.set("limit", String(params.limit));
  if (params.offset) query.set("offset", String(params.offset));
  const qs = query.toString();
  return apiRequest<{ contacts: CampaignContact[]; total: number }>(`${base}/${id}/contacts${qs ? `?${qs}` : ""}`);
}

export function downloadCampaignContacts(id: string) {
  return apiDownload(`${base}/${id}/export`, "campaign-contacts.csv");
}

/** Whether a campaign still changes on its own (so the UI keeps refreshing it). */
export function isLive(status: CampaignStatus) {
  return status === "running" || status === "scheduled" || status === "paused";
}
