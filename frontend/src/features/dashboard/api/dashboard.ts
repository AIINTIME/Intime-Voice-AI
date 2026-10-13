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

function _filterParams(sinceDays?: number | null, agentId?: string | null): string {
  const query = new URLSearchParams();
  if (sinceDays) query.set("since_days", String(sinceDays));
  if (agentId) query.set("agent_id", agentId);
  const qs = query.toString();
  return qs ? `?${qs}` : "";
}

export function getDashboardKpis(sinceDays?: number | null, agentId?: string | null) {
  return apiRequest<DashboardKpis>(`/api/dashboard/kpis${_filterParams(sinceDays, agentId)}`);
}

export function getCallVolume(agentId?: string | null, hours = 24) {
  const query = new URLSearchParams({ hours: String(hours) });
  if (agentId) query.set("agent_id", agentId);
  return apiRequest<{ data: CallVolumePoint[] }>(`/api/dashboard/call-volume?${query.toString()}`);
}

export function getCountryVolume(sinceDays?: number | null, agentId?: string | null) {
  return apiRequest<{ countries: CountryVolumeItem[] }>(`/api/dashboard/country-volume${_filterParams(sinceDays, agentId)}`);
}
