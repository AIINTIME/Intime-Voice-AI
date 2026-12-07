// Preview-only data for the large widgets in the Add KPI panel. It is built from the existing mock file
// (Mockup Data/app/dashboard/dashboard.ts), so a preview shows a full, lively card. None of this reaches the
// dashboard itself: widgets on the page use real data or an empty state.

import {
  alerts as mockAlerts, callsOutcomes, campaignFunnel, languageDistribution, recentConversations, topAgents,
  type CallsOutcomes,
} from "@mock/dashboard/dashboard";
import type { AgentLeaderboardItem, DashboardAlert, LanguageShareItem } from "@/features/dashboard/api/dashboard";

/** A dashboard alert whose `code` may be any string: unknown codes simply show the English title and detail. */
export type AlertItem = Omit<DashboardAlert, "code"> & { code: string };

/** The columns the Recent Conversations table needs. A real call record satisfies this too. */
export interface RecentRow {
  id: string;
  contactName: string | null;
  contactPhone: string | null;
  agentName: string | null;
  agentId: string | null;
  durationSec: number | null;
  disposition: string;
  isLive: boolean;
  /** Preview rows carry their own language; real rows are looked up from the agent. */
  language?: string | null;
}

export const PREVIEW_CALLS_OUTCOMES: CallsOutcomes = {
  ...callsOutcomes,
  series: callsOutcomes.series.filter((s) => s.key !== "appointments"),
};

export const PREVIEW_FUNNEL = campaignFunnel;

export const PREVIEW_LANGUAGES: LanguageShareItem[] = languageDistribution.map((l) => ({
  language: l.language === "Other" ? "__other__" : l.language,
  pct: l.pct,
  calls: l.pct * 100,
}));

export const PREVIEW_TOP_AGENTS: AgentLeaderboardItem[] = topAgents.map((a, i) => {
  const dials = Math.round(a.values.qualified * 30);
  return {
    agentId: `preview-${i}`,
    agentName: a.name,
    dials,
    connects: Math.round((dials * a.values.connect) / 100),
    connectRate: a.values.connect,
    qualifiedLeads: Math.round(a.values.qualified),
  };
});

const ALERT_AGE_MIN = [12, 28, 60, 120, 180, 300];
const NOW = Date.now();
export const PREVIEW_ALERTS: AlertItem[] = mockAlerts.map((a, i) => ({
  id: `preview-${a.id}`,
  code: `preview_${a.id}`,
  severity: a.severity,
  title: a.title,
  detail: a.detail,
  time: new Date(NOW - (ALERT_AGE_MIN[i] ?? 60) * 60_000).toISOString(),
  params: {},
}));

const DISPOSITION_FIX: Record<string, string> = { Qualified: "Qualified Lead", "Follow-Up Needed": "Follow-up Needed" };
export const PREVIEW_RECENT: RecentRow[] = recentConversations.map((c) => {
  const [m, s] = c.duration.split(":").map(Number);
  return {
    id: `preview-${c.id}`,
    contactName: c.name,
    contactPhone: c.phone,
    agentName: c.agent,
    agentId: null,
    durationSec: m * 60 + s,
    disposition: DISPOSITION_FIX[c.outcome.label] ?? c.outcome.label,
    isLive: c.status.label === "Live",
    language: c.language,
  };
});
