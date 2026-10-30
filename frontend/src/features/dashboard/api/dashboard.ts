import { apiRequest } from "@/lib/api/client";

export interface DashboardKpis {
  totalCalls: number;
  totalBilledDurationMin: number;
  totalContactsCreated: number;
  successRate: number;
  dials: number;
  connects: number;
  connectRate: number;
  voicemails: number;
  outreaches: number;
  reached: number;
  reachRate: number;
  qualifiedLeads: number;
  received: number;
  answered: number;
  answerRate: number;
  missed: number;
}

export interface CallVolumePoint {
  time: string;
  inbound: number;
  outbound: number;
}

export interface DailyTrendPoint {
  date: string; // ISO "YYYY-MM-DD", IST calendar day
  totalCalls: number;
  connectedCalls: number;
  qualifiedLeads: number;
}

export interface CountryVolumeItem {
  country: string;
  calls: number;
  successRate: number;
  answered: number;
  dropped: number;
  qualifiedLead: number;
  followUpNeeded: number;
  voicemail: number;
  notInterested: number;
}

export interface DashboardFilterParams {
  sinceDays?: number | null;
  /** Custom range (IST calendar days, inclusive of endDate) — takes precedence over sinceDays
   *  when both are present; the Dashboard page only ever sends one or the other. */
  startDate?: string;
  endDate?: string;
  agentId?: string | null;
  disposition?: string[];
  /** Agent.primary_language — filters to calls placed by agents configured for this language. */
  language?: string | null;
}

function _filterParams(params: DashboardFilterParams): string {
  const query = new URLSearchParams();
  if (params.startDate && params.endDate) {
    query.set("start_date", params.startDate);
    query.set("end_date", params.endDate);
  } else if (params.sinceDays) {
    query.set("since_days", String(params.sinceDays));
  }
  if (params.agentId) query.set("agent_id", params.agentId);
  if (params.disposition?.length) query.set("disposition", params.disposition.join(","));
  if (params.language) query.set("language", params.language);
  const qs = query.toString();
  return qs ? `?${qs}` : "";
}

export function getDashboardKpis(params: DashboardFilterParams) {
  return apiRequest<DashboardKpis>(`/api/dashboard/kpis${_filterParams(params)}`);
}

// Deliberately NOT affected by the Dashboard's date-range/Status filter — stays a fixed "last 24h"
// view by design (established scope decision); only agentId is applied, same as before.
export function getCallVolume(agentId?: string | null, hours = 24) {
  const query = new URLSearchParams({ hours: String(hours) });
  if (agentId) query.set("agent_id", agentId);
  return apiRequest<{ data: CallVolumePoint[] }>(`/api/dashboard/call-volume?${query.toString()}`);
}

export interface DailyTrendParams {
  days?: number;
  startDate?: string;
  endDate?: string;
  agentId?: string | null;
  language?: string | null;
}

export function getDailyTrend(params: DailyTrendParams = {}) {
  const query = new URLSearchParams();
  if (params.startDate && params.endDate) {
    query.set("start_date", params.startDate);
    query.set("end_date", params.endDate);
  } else {
    query.set("days", String(params.days ?? 7));
  }
  if (params.agentId) query.set("agent_id", params.agentId);
  if (params.language) query.set("language", params.language);
  return apiRequest<{ data: DailyTrendPoint[] }>(`/api/dashboard/daily-trend?${query.toString()}`);
}

export function getCountryVolume(params: DashboardFilterParams) {
  return apiRequest<{ countries: CountryVolumeItem[] }>(`/api/dashboard/country-volume${_filterParams(params)}`);
}

export interface NotificationItem {
  id: string;
  type: "qualified_lead" | "failed_call";
  title: string;
  detail: string;
  time: string;
  severity: "High" | "Medium" | "Low";
}

export function getNotifications(sinceIso: string, limit = 20) {
  const query = new URLSearchParams({ since: sinceIso, limit: String(limit) });
  return apiRequest<{ data: NotificationItem[]; serverTime: string }>(`/api/dashboard/notifications?${query.toString()}`);
}

export interface AgentLeaderboardItem {
  agentId: string;
  agentName: string;
  dials: number;
  connects: number;
  connectRate: number;
  qualifiedLeads: number;
}

export function getAgentLeaderboard(params: DashboardFilterParams & { limit?: number } = {}) {
  const query = new URLSearchParams();
  if (params.startDate && params.endDate) {
    query.set("start_date", params.startDate);
    query.set("end_date", params.endDate);
  } else if (params.sinceDays) {
    query.set("since_days", String(params.sinceDays));
  }
  if (params.language) query.set("language", params.language);
  if (params.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return apiRequest<{ data: AgentLeaderboardItem[] }>(`/api/dashboard/agent-leaderboard${qs ? `?${qs}` : ""}`);
}

export interface FailedCallRateAlertItem {
  id: string;
  title: string;
  detail: string;
  severity: "High" | "Medium" | "Low";
}

export function getFailedCallRateAlert() {
  return apiRequest<{ alert: FailedCallRateAlertItem | null }>(`/api/dashboard/failed-call-rate-alert`);
}
