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

export function getCountryVolume(params: DashboardFilterParams) {
  return apiRequest<{ countries: CountryVolumeItem[] }>(`/api/dashboard/country-volume${_filterParams(params)}`);
}
