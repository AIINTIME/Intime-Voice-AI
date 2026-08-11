// Mock data for the Evaluations tab group (Quality & Analysis, Compliance & Audit, Audit Logs).
// Shapes mirror the indicative API contracts named in the build spec — swap for real fetches without touching component props.

import { clients, breachTypes, type Client, type BreachType } from "@/lib/calls-data";
import { agents, type RegressionBadge } from "@/lib/agent-studio-data";

const FIXED_LOCALE = "en-US";
const FIXED_TZ = "UTC";

export function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(FIXED_LOCALE, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: FIXED_TZ,
  });
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(FIXED_LOCALE, {
    month: "short",
    day: "numeric",
    timeZone: FIXED_TZ,
  });
}

function seedRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}
const rand = seedRandom(101);

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

// ---------- Audit Logs ----------

export type AuditAction = "create" | "update" | "delete" | "publish" | "export";
export type AuditEntityType =
  | "Agent"
  | "AgentVersion"
  | "Contact"
  | "Recording"
  | "Campaign"
  | "Trunk"
  | "Tool"
  | "MCPConnection"
  | "KnowledgeCollection";

export const auditActionTone: Record<AuditAction, "success" | "warning" | "danger" | "info" | "neutral"> = {
  create: "success",
  update: "info",
  delete: "danger",
  publish: "success",
  export: "neutral",
};

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  entityName: string;
  entityHref: string | null;
  summary: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  timestamp: string;
  client: Client;
}

const actors = [
  { id: "u_1", name: "Mainak Chaudhuri" },
  { id: "u_2", name: "E1 — Priya Menon" },
  { id: "u_3", name: "E2 — Rohit Sinha" },
  { id: "u_4", name: "E3 — Ananya Rao" },
  { id: "u_5", name: "E4 — Karan Bedi" },
  { id: "u_6", name: "E5 — Divya Nair" },
];

const entityCatalog: { type: AuditEntityType; id: string; name: string; href: string | null }[] = [
  { type: "Agent", id: "agent_hit_inbound", name: "HIT Inbound Admissions", href: "/agent-studio/agents" },
  { type: "AgentVersion", id: "agent_hit_inbound_v43", name: "HIT Inbound Admissions · v43", href: "/agent-studio/agents" },
  { type: "AgentVersion", id: "agent_hit_outbound_v110", name: "HIT Outbound Admissions · v110", href: "/agent-studio/agents" },
  { type: "Contact", id: "ct_14", name: "Rohan Iyer", href: "/calls/contacts" },
  { type: "Recording", id: "rec_9", name: "Recording · call_9", href: "/calls/recordings" },
  { type: "Campaign", id: "camp_1", name: "Fall Admissions Push", href: "/calls/campaigns" },
  { type: "Trunk", id: "trunk_vobiz", name: "Vobiz Primary", href: "/calls/sip-trunk" },
  { type: "Tool", id: "tool_billing_lookup", name: "lookup_billing_balance", href: "/agent-studio/tools" },
  { type: "MCPConnection", id: "mcp_billing_gateway", name: "Billing Gateway MCP", href: "/agent-studio/mcps" },
  { type: "KnowledgeCollection", id: "kb_hit_handbook", name: "HIT Student Handbook 2026", href: "/agent-studio/knowledge-base" },
];

const actions: AuditAction[] = ["create", "update", "delete", "publish", "export"];

const summaryTemplates: Record<AuditAction, (e: string) => string> = {
  create: (e) => `Created ${e}`,
  update: (e) => `Updated fields on ${e}`,
  delete: (e) => `Deleted ${e}`,
  publish: (e) => `Published new version of ${e}`,
  export: (e) => `Exported data from ${e}`,
};

function stateFor(entity: (typeof entityCatalog)[number], action: AuditAction): {
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
} {
  if (action === "create") return { before: null, after: { status: "active", createdAt: "2026-08-11T05:12:00Z" } };
  if (action === "delete") return { before: { status: "active" }, after: null };
  if (action === "publish") {
    return {
      before: { isPublished: false, version: "v42" },
      after: { isPublished: true, version: "v43" },
    };
  }
  if (action === "export") return { before: null, after: { format: "CSV", rowCount: 340 } };
  return {
    before: { status: "active", promptVersion: "v42", callingHours: "9:00 AM – 6:00 PM IST" },
    after: { status: "active", promptVersion: "v43", callingHours: "9:00 AM – 7:00 PM IST" },
  };
}

export const auditLogs: AuditLogEntry[] = Array.from({ length: 86 }, (_, i) => {
  const actor = pick(actors);
  const entity = pick(entityCatalog);
  const action = pick(actions);
  const hoursAgo = Math.floor(rand() * 30 * 24);
  const { before, after } = stateFor(entity, action);
  return {
    id: `audit_${i + 1}`,
    actorId: actor.id,
    actorName: actor.name,
    action,
    entityType: entity.type,
    entityId: entity.id,
    entityName: entity.name,
    entityHref: entity.href,
    summary: summaryTemplates[action](entity.name),
    beforeState: before,
    afterState: after,
    timestamp: new Date(Date.now() - hoursAgo * 3600000).toISOString(),
    client: pick(clients),
  };
}).sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

// ---------- Compliance & Audit ----------

export interface ComplianceSnapshot {
  client: Client;
  period: string;
  consentCaptureRate: number;
  consentCaptureTrend: number;
  dndScrubComplianceRate: number;
  dndScrubTrend: number;
  callingHoursViolationCount: number;
  callingHoursTrend: number;
  retentionOverdueCount: number;
  retentionTrend: number;
  computedAt: string;
}

export const complianceSnapshots: Record<Client, ComplianceSnapshot> = {
  HIT: {
    client: "HIT",
    period: "This month",
    consentCaptureRate: 91,
    consentCaptureTrend: 3,
    dndScrubComplianceRate: 97,
    dndScrubTrend: 1,
    callingHoursViolationCount: 4,
    callingHoursTrend: -2,
    retentionOverdueCount: 2,
    retentionTrend: 1,
    computedAt: "2026-08-11T06:00:00Z",
  },
  "PS Voice AI": {
    client: "PS Voice AI",
    period: "This month",
    consentCaptureRate: 78,
    consentCaptureTrend: -5,
    dndScrubComplianceRate: 100,
    dndScrubTrend: 0,
    callingHoursViolationCount: 0,
    callingHoursTrend: 0,
    retentionOverdueCount: 0,
    retentionTrend: 0,
    computedAt: "2026-08-11T06:00:00Z",
  },
  "AI For Everyone": {
    client: "AI For Everyone",
    period: "This month",
    consentCaptureRate: 64,
    consentCaptureTrend: -1,
    dndScrubComplianceRate: 88,
    dndScrubTrend: -4,
    callingHoursViolationCount: 1,
    callingHoursTrend: 1,
    retentionOverdueCount: 3,
    retentionTrend: 2,
    computedAt: "2026-08-11T06:00:00Z",
  },
};

export type ComplianceCheckStatus = "pass" | "fail" | "warning";

export interface ComplianceCheck {
  id: string;
  name: string;
  client: Client;
  status: ComplianceCheckStatus;
  lastVerified: string;
  owner: string;
  violatingCallFilter: string;
  violatingCount: number;
}

export const complianceChecks: ComplianceCheck[] = [
  { id: "chk_1", name: "DND scrub before dial", client: "HIT", status: "pass", lastVerified: "2026-08-11T05:00:00Z", owner: "Mainak Chaudhuri", violatingCallFilter: "breach=DND Not Honored", violatingCount: 0 },
  { id: "chk_2", name: "Consent captured before recording", client: "HIT", status: "warning", lastVerified: "2026-08-10T22:00:00Z", owner: "Priya Menon", violatingCallFilter: "breach=Recording Consent Missing", violatingCount: 3 },
  { id: "chk_3", name: "Calling-hours window respected", client: "HIT", status: "fail", lastVerified: "2026-08-11T05:00:00Z", owner: "Rohit Sinha", violatingCallFilter: "breach=Calling Hours Violation", violatingCount: 4 },
  { id: "chk_4", name: "Retention policy honored (recordings)", client: "HIT", status: "warning", lastVerified: "2026-08-09T18:00:00Z", owner: "Mainak Chaudhuri", violatingCallFilter: "retention_overdue=true", violatingCount: 2 },
  { id: "chk_5", name: "DND scrub before dial", client: "PS Voice AI", status: "pass", lastVerified: "2026-08-11T05:00:00Z", owner: "Ananya Rao", violatingCallFilter: "breach=DND Not Honored", violatingCount: 0 },
  { id: "chk_6", name: "Consent captured before recording", client: "PS Voice AI", status: "fail", lastVerified: "2026-08-10T14:00:00Z", owner: "Ananya Rao", violatingCallFilter: "breach=No Consent on File", violatingCount: 6 },
  { id: "chk_7", name: "Calling-hours window respected", client: "AI For Everyone", status: "pass", lastVerified: "2026-08-11T05:00:00Z", owner: "Karan Bedi", violatingCallFilter: "breach=Calling Hours Violation", violatingCount: 0 },
  { id: "chk_8", name: "Retention policy honored (recordings)", client: "AI For Everyone", status: "warning", lastVerified: "2026-08-09T09:00:00Z", owner: "Divya Nair", violatingCallFilter: "retention_overdue=true", violatingCount: 3 },
];

// ---------- Quality & Analysis ----------

export interface BreachTrendPoint {
  date: string;
  breachRate: number;
  connectRate: number;
}

export const breachTrend: BreachTrendPoint[] = Array.from({ length: 14 }, (_, i) => {
  const daysAgo = 13 - i;
  return {
    date: new Date(Date.now() - daysAgo * 86400000).toISOString(),
    breachRate: Math.round((8 + rand() * 10) * 10) / 10,
    connectRate: Math.round((48 + rand() * 18) * 10) / 10,
  };
});

export interface BreachBreakdownRow {
  breachType: BreachType;
  count: number;
  pctOfTotal: number;
  trend: number;
  primaryAgent: string;
  primaryAgentId: string;
}

export const breachBreakdown: BreachBreakdownRow[] = breachTypes.map((type) => {
  const count = Math.floor(4 + rand() * 40);
  return {
    breachType: type,
    count,
    pctOfTotal: Math.round((count / 320) * 1000) / 10,
    trend: Math.round((rand() - 0.5) * 20),
    primaryAgent: pick(agents).name,
    primaryAgentId: pick(agents).id,
  };
}).sort((a, b) => b.count - a.count);

export interface AgentComparisonRow {
  agentId: string;
  agentName: string;
  successRate: number;
  breachCount: number;
  regressionStatus: RegressionBadge;
  lastPublished: string | null;
}

export const agentComparison: AgentComparisonRow[] = agents.map((a) => ({
  agentId: a.id,
  agentName: a.name,
  successRate: Math.round((55 + rand() * 40) * 10) / 10,
  breachCount: Math.floor(rand() * 18),
  regressionStatus: a.latestRegressionResult,
  lastPublished: a.currentPublishedVersion ? a.lastEditedAt : null,
}));
