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

export function getDashboardKpis() {
  return apiRequest<DashboardKpis>("/api/dashboard/kpis");
}

export function getCallVolume(hours = 24) {
  return apiRequest<{ data: CallVolumePoint[] }>(`/api/dashboard/call-volume?hours=${hours}`);
}

export function getCountryVolume() {
  return apiRequest<{ countries: CountryVolumeItem[] }>("/api/dashboard/country-volume");
}
