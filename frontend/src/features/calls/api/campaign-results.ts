import { apiRequest } from "@/lib/api/client";
import type { Campaign } from "@/features/calls/api/campaigns";
import type { CallRecord } from "@/features/calls/api/calls";

export type LeadTemperature = "hot" | "warm" | "cold";

export const leadTemperatureLabel: Record<LeadTemperature, string> = { hot: "Hot", warm: "Warm", cold: "Cold" };
export const leadTemperatureTone: Record<LeadTemperature, "danger" | "warning" | "info"> = { hot: "danger", warm: "warning", cold: "info" };
export const leadTemperatureHelp: Record<LeadTemperature, string> = {
  hot: "Ready to go ahead: asked the price, agreed to a visit or booking, gave a callback time.",
  warm: "Interested but not ready: wants more information or says maybe later.",
  cold: "Not interested, wrong person, or asked not to be called.",
};

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
  pctOfPrevious: number | null;
}

export interface TimeBucket {
  bucket: number;
  dialed: number;
  answered: number;
  hot: number;
  answerRatePct: number;
}

export interface LeadRow {
  callId: string;
  name: string | null;
  phone: string | null;
  temperature: LeadTemperature;
  reason: string | null;
  source: "ai" | "manual" | null;
  converted: boolean;
  calledAt: string;
}

export interface CampaignResults {
  campaignId: string;
  name: string;
  status: string;
  agentName: string | null;
  contactsTotal: number;
  dialed: number;
  inFlight: number;
  answered: number;
  conversations: number;
  hot: number;
  warm: number;
  cold: number;
  unscored: number;
  converted: number;
  answerRatePct: number;
  conversationRatePct: number;
  hotRatePct: number;
  warmOrHotRatePct: number;
  convertedRatePct: number;
  avgCallSeconds: number;
  enoughData: boolean;
  funnel: FunnelStep[];
  byHour: TimeBucket[];
  byWeekday: TimeBucket[];
  leads: LeadRow[];
  timezone: string;
  leadRubric: string | null;
}

export interface CampaignResultsList {
  items: CampaignResults[];
  minAnsweredForRanking: number;
}

export interface ScoreLeadsResult {
  eligible: number;
  scored: number;
  failed: number;
  remaining: number;
}

export function listCampaignResults(ids?: string[]) {
  const q = ids?.length ? `?ids=${ids.join(",")}` : "";
  return apiRequest<CampaignResultsList>(`/api/campaigns/results${q}`);
}

/** A person's override of the AI's rating, and/or marking the lead as a real sale or booking. */
export function updateCallLead(callId: string, input: { temperature?: LeadTemperature; reason?: string; converted?: boolean }) {
  return apiRequest<CallRecord>(`/api/calls/${callId}/lead`, { method: "PATCH", body: JSON.stringify(input) });
}

export function scoreCampaignLeads(campaignId: string, dryRun = false) {
  return apiRequest<ScoreLeadsResult>(`/api/campaigns/${campaignId}/score-leads?dry_run=${dryRun}`, { method: "POST" });
}

export function saveLeadRubric(campaignId: string, leadRubric: string) {
  return apiRequest<Campaign>(`/api/campaigns/${campaignId}/lead-rubric`, { method: "PATCH", body: JSON.stringify({ leadRubric }) });
}
