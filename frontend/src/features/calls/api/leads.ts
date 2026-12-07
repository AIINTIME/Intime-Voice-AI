import { apiDownload, apiRequest } from "@/lib/api/client";

export type LeadTemperature = "hot" | "warm" | "cold";
export type LeadStage = "new" | "contacted" | "interested" | "follow_up" | "won" | "lost";

export const LEAD_STAGES: LeadStage[] = ["new", "contacted", "interested", "follow_up", "won", "lost"];

export const leadStageLabel: Record<LeadStage, string> = {
  new: "New",
  contacted: "Contacted",
  interested: "Interested",
  follow_up: "Follow-up",
  won: "Won",
  lost: "Lost",
};

export const leadStageTone: Record<LeadStage, "success" | "warning" | "danger" | "neutral" | "info"> = {
  new: "neutral",
  contacted: "info",
  interested: "warning",
  follow_up: "info",
  won: "success",
  lost: "danger",
};

export const temperatureLabel: Record<LeadTemperature, string> = { hot: "Hot", warm: "Warm", cold: "Cold" };
export const temperatureTone: Record<LeadTemperature, "success" | "warning" | "danger" | "neutral" | "info"> = {
  hot: "danger",
  warm: "warning",
  cold: "info",
};

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  temperature: LeadTemperature | null;
  temperatureSource: "ai" | "manual" | null;
  temperatureReason: string | null;
  stage: LeadStage;
  lostReason: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  nextFollowUpAt: string | null;
  followUpAttempts: number;
  lastCampaignId: string | null;
  lastCampaignName: string | null;
  lastCallId: string | null;
  lastContactedAt: string | null;
  convertedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadList {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LeadSummary {
  total: number;
  hot: number;
  warm: number;
  cold: number;
  unrated: number;
  due: number;
  byStage: Record<string, number>;
}

export interface LeadActivity {
  id: string;
  kind: "note" | "temperature" | "stage" | "owner" | "follow_up" | "call" | string;
  actorUserId: string | null;
  actorName: string | null;
  body: string | null;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface LeadCall {
  id: string;
  campaignId: string | null;
  startedAt: string;
  durationSec: number | null;
  disposition: string;
  leadTemperature: string | null;
  leadReason: string | null;
}

export interface LeadDetail {
  lead: Lead;
  activities: LeadActivity[];
  calls: LeadCall[];
}

export interface LeadFilters {
  temperature?: LeadTemperature | "unrated" | "";
  stage?: LeadStage | "";
  owner?: "me" | "none" | string;
  campaignId?: string;
  due?: boolean;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface LeadPatch {
  stage?: LeadStage;
  lostReason?: string | null;
  temperature?: LeadTemperature;
  temperatureReason?: string | null;
  ownerUserId?: string | null;
  nextFollowUpAt?: string | null;
}

function query(f: LeadFilters): string {
  const p = new URLSearchParams();
  if (f.temperature) p.set("temperature", f.temperature);
  if (f.stage) p.set("stage", f.stage);
  if (f.owner) p.set("owner", f.owner);
  if (f.campaignId) p.set("campaign_id", f.campaignId);
  if (f.due) p.set("due", "true");
  if (f.q?.trim()) p.set("q", f.q.trim());
  if (f.page) p.set("page", String(f.page));
  if (f.pageSize) p.set("page_size", String(f.pageSize));
  const s = p.toString();
  return s ? `?${s}` : "";
}

const base = "/api/leads";

export function listLeads(filters: LeadFilters = {}) {
  return apiRequest<LeadList>(`${base}${query(filters)}`);
}

export function getLeadSummary() {
  return apiRequest<LeadSummary>(`${base}/summary`);
}

export function getLead(id: string) {
  return apiRequest<LeadDetail>(`${base}/${id}`);
}

export function updateLead(id: string, patch: LeadPatch) {
  return apiRequest<Lead>(`${base}/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export function addLeadNote(id: string, body: string) {
  return apiRequest<LeadActivity>(`${base}/${id}/notes`, { method: "POST", body: JSON.stringify({ body }) });
}

export function requestFollowUpCall(id: string) {
  return apiRequest<{ queued: boolean; message: string; lead: Lead }>(`${base}/${id}/follow-up-call`, { method: "POST" });
}

export function exportLeads(filters: LeadFilters = {}) {
  return apiDownload(`${base}/export${query({ ...filters, page: undefined, pageSize: undefined })}`, "leads.csv");
}

/** One plain sentence for a timeline row. */
export function describeActivity(a: LeadActivity): string {
  const d = (a.detail ?? {}) as Record<string, unknown>;
  const who = a.actorName ?? "System";
  switch (a.kind) {
    case "note":
      return a.body ?? "";
    case "temperature":
      return `${who} set the lead to ${String(d.to ?? "")}${d.source === "ai" ? " (AI)" : ""}${d.reason ? `: ${String(d.reason)}` : ""}`;
    case "stage":
      return `${who} moved the lead from ${leadStageLabel[d.from as LeadStage] ?? String(d.from)} to ${leadStageLabel[d.to as LeadStage] ?? String(d.to)}${d.lost_reason ? ` (${String(d.lost_reason)})` : ""}`;
    case "owner":
      return d.to_name ? `${who} gave the lead to ${String(d.to_name)}` : `${who} removed the owner`;
    case "follow_up": {
      const action = String(d.action ?? "");
      if (action === "queued") return `${d.by === "auto" ? "The campaign" : who} added the lead to the call queue again (round ${String(d.round ?? "")})`;
      if (action === "scheduled") return "A follow-up call was planned automatically";
      if (action === "not_queued") return `No follow-up call: ${String(d.reason ?? "")}`;
      if (action === "cleared") return `${who} cleared the follow-up date`;
      return `${who} set a follow-up date`;
    }
    default:
      return a.kind;
  }
}
