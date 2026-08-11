// Mock data for the Developers tab group (API Keys, Webhooks, MCP).
// Shapes mirror the indicative API contracts named in the build spec — swap for real fetches without touching component props.

function fmtRelative(iso: string | null) {
  if (!iso) return "—";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export { fmtRelative };

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export { fmtDateTime };

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------

export type ApiKeyScope = "read:calls" | "write:campaigns" | "read:compliance" | "read:agents" | "write:agents" | "read:contacts";

export const apiKeyScopes: { value: ApiKeyScope; label: string }[] = [
  { value: "read:calls", label: "Read Calls" },
  { value: "write:campaigns", label: "Write Campaigns" },
  { value: "read:compliance", label: "Read Compliance" },
  { value: "read:agents", label: "Read Agents" },
  { value: "write:agents", label: "Write Agents" },
  { value: "read:contacts", label: "Read Contacts" },
];

export type ApiKeyStatus = "active" | "revoked";

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  status: ApiKeyStatus;
}

export const apiKeys: ApiKey[] = [
  {
    id: "key_1",
    name: "CRM Sync Service",
    keyPrefix: "vops_live_a1B2",
    scopes: ["read:calls", "read:contacts"],
    createdBy: "Mainak Chaudhuri",
    createdAt: "2026-06-02T09:00:00Z",
    lastUsedAt: "2026-08-11T07:20:00Z",
    status: "active",
  },
  {
    id: "key_2",
    name: "Compliance Dashboard (client-side)",
    keyPrefix: "vops_live_c9F3",
    scopes: ["read:compliance"],
    createdBy: "Priya Nair",
    createdAt: "2026-05-18T13:30:00Z",
    lastUsedAt: "2026-08-10T22:05:00Z",
    status: "active",
  },
  {
    id: "key_3",
    name: "Campaign Automation Job",
    keyPrefix: "vops_live_9dE7",
    scopes: ["write:campaigns", "read:calls"],
    createdBy: "Rohan Mehta",
    createdAt: "2026-04-11T10:15:00Z",
    lastUsedAt: null,
    status: "active",
  },
  {
    id: "key_4",
    name: "Legacy Integration Test",
    keyPrefix: "vops_live_0kL1",
    scopes: ["read:calls"],
    createdBy: "Mainak Chaudhuri",
    createdAt: "2026-01-20T08:00:00Z",
    lastUsedAt: "2026-03-02T11:40:00Z",
    status: "revoked",
  },
];

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export type WebhookEventType =
  | "call.completed"
  | "campaign.finished"
  | "agent.published"
  | "compliance.violation_detected"
  | "regression.run_completed";

export const webhookEventGroups: { group: string; events: { value: WebhookEventType; label: string }[] }[] = [
  { group: "Calls", events: [{ value: "call.completed", label: "Call Completed" }] },
  { group: "Calls", events: [{ value: "campaign.finished", label: "Campaign Finished" }] },
  { group: "Agent Studio", events: [{ value: "agent.published", label: "Agent Published" }] },
  { group: "Agent Studio", events: [{ value: "regression.run_completed", label: "Regression Run Completed" }] },
  { group: "Evaluations", events: [{ value: "compliance.violation_detected", label: "Compliance Violation Detected" }] },
];

export type WebhookStatus = "active" | "paused" | "failing";

export interface WebhookSubscription {
  id: string;
  name: string;
  targetUrl: string;
  eventTypes: WebhookEventType[];
  signingSecretMasked: string;
  signingSecretFull: string;
  status: WebhookStatus;
  clientScope: string | null;
  lastDeliveryAt: string | null;
}

export const webhookSubscriptions: WebhookSubscription[] = [
  {
    id: "wh_1",
    name: "Slack — Compliance Alerts",
    targetUrl: "https://hooks.slack.com/services/T0/B0/xxxxxxxxxxxx",
    eventTypes: ["compliance.violation_detected"],
    signingSecretMasked: "whsec_····9f2A",
    signingSecretFull: "whsec_8f61a2f0c9e4b7d29f2A",
    status: "active",
    clientScope: null,
    lastDeliveryAt: "2026-08-11T08:12:00Z",
  },
  {
    id: "wh_2",
    name: "Client Portal — Call Completions",
    targetUrl: "https://api.hitcampus.example.com/webhooks/voiceops",
    eventTypes: ["call.completed"],
    signingSecretMasked: "whsec_····7c1D",
    signingSecretFull: "whsec_2b90d1e6a4f837c17c1D",
    status: "failing",
    clientScope: "HIT",
    lastDeliveryAt: "2026-08-11T05:40:00Z",
  },
  {
    id: "wh_3",
    name: "Ops — Campaign + Regression Notifications",
    targetUrl: "https://ops.internal.vobiz.ai/hooks/voiceops-events",
    eventTypes: ["campaign.finished", "regression.run_completed", "agent.published"],
    signingSecretMasked: "whsec_····3bE8",
    signingSecretFull: "whsec_759ac31b0d4e293bE8",
    status: "active",
    clientScope: null,
    lastDeliveryAt: "2026-08-11T06:55:00Z",
  },
  {
    id: "wh_4",
    name: "PS Voice AI — Agent Publish Sync",
    targetUrl: "https://psvoice.example.com/api/hooks/agent-events",
    eventTypes: ["agent.published"],
    signingSecretMasked: "whsec_····1aC4",
    signingSecretFull: "whsec_44dfb108e2a5c9d11aC4",
    status: "paused",
    clientScope: "PS Voice AI",
    lastDeliveryAt: "2026-08-04T14:20:00Z",
  },
];

export interface WebhookDelivery {
  id: string;
  subscriptionId: string;
  eventType: WebhookEventType;
  payloadSummary: string;
  payloadFull: string;
  httpStatus: number | null;
  attemptCount: number;
  deliveredAt: string;
  nextRetryAt: string | null;
}

export const webhookDeliveries: WebhookDelivery[] = [
  {
    id: "del_1",
    subscriptionId: "wh_2",
    eventType: "call.completed",
    payloadSummary: '{ "call_id": "call_8f21", "client": "HIT", "duration_s": 184, ...',
    payloadFull: JSON.stringify({ call_id: "call_8f21", client: "HIT", duration_s: 184, disposition: "interested", agent_id: "agent_hit_admissions" }, null, 2),
    httpStatus: 504,
    attemptCount: 4,
    deliveredAt: "2026-08-11T05:40:00Z",
    nextRetryAt: "2026-08-11T09:40:00Z",
  },
  {
    id: "del_2",
    subscriptionId: "wh_2",
    eventType: "call.completed",
    payloadSummary: '{ "call_id": "call_8f19", "client": "HIT", "duration_s": 92, ...',
    payloadFull: JSON.stringify({ call_id: "call_8f19", client: "HIT", duration_s: 92, disposition: "callback", agent_id: "agent_hit_admissions" }, null, 2),
    httpStatus: 504,
    attemptCount: 4,
    deliveredAt: "2026-08-11T02:15:00Z",
    nextRetryAt: null,
  },
  {
    id: "del_3",
    subscriptionId: "wh_2",
    eventType: "call.completed",
    payloadSummary: '{ "call_id": "call_8f02", "client": "HIT", "duration_s": 210, ...',
    payloadFull: JSON.stringify({ call_id: "call_8f02", client: "HIT", duration_s: 210, disposition: "not_interested", agent_id: "agent_hit_admissions" }, null, 2),
    httpStatus: 200,
    attemptCount: 1,
    deliveredAt: "2026-08-10T19:05:00Z",
    nextRetryAt: null,
  },
  {
    id: "del_4",
    subscriptionId: "wh_1",
    eventType: "compliance.violation_detected",
    payloadSummary: '{ "check": "DND Scrub", "client": "AI For Everyone", "call_id": "call_9a03", ...',
    payloadFull: JSON.stringify({ check: "DND Scrub", client: "AI For Everyone", call_id: "call_9a03", severity: "high" }, null, 2),
    httpStatus: 200,
    attemptCount: 1,
    deliveredAt: "2026-08-11T08:12:00Z",
    nextRetryAt: null,
  },
  {
    id: "del_5",
    subscriptionId: "wh_3",
    eventType: "regression.run_completed",
    payloadSummary: '{ "run_id": "run_442", "agent_id": "agent_hit_admissions", "pass_rate": 0.97, ...',
    payloadFull: JSON.stringify({ run_id: "run_442", agent_id: "agent_hit_admissions", pass_rate: 0.97, failed_cases: 2 }, null, 2),
    httpStatus: 200,
    attemptCount: 1,
    deliveredAt: "2026-08-11T06:55:00Z",
    nextRetryAt: null,
  },
];

// ---------------------------------------------------------------------------
// MCP (VoiceOps MCP Server)
// ---------------------------------------------------------------------------

export interface MCPToolGroup {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

export const mcpConfig = {
  endpointUrl: "https://mcp.voiceops.vobiz.ai/v1/sse",
  authTokenMasked: "vops_mcp_····k92Q",
  authTokenFull: "vops_mcp_7d4e1a9c6b3f8092k92Q",
};

export const mcpToolGroups: MCPToolGroup[] = [
  { key: "calls", label: "Calls Data", description: "Query call records, dispositions, and breach tags.", enabled: true },
  { key: "contacts", label: "Contacts Data", description: "Query contact records, consent status, and DND state.", enabled: true },
  { key: "campaigns", label: "Campaign Control", description: "Read and trigger outbound campaign runs.", enabled: false },
  { key: "agents", label: "Agent / Regression Data", description: "Query agent configs, published versions, and regression test results.", enabled: true },
  { key: "compliance", label: "Compliance Reports", description: "Query compliance checks, violations, and audit snapshots.", enabled: false },
];

export interface MCPConnectedClient {
  id: string;
  clientLabel: string;
  lastConnectedAt: string;
  toolCallsCount7d: number;
}

export const mcpConnectedClients: MCPConnectedClient[] = [
  { id: "mcp_c1", clientLabel: "Claude Code — Mainak Chaudhuri", lastConnectedAt: "2026-08-11T09:05:00Z", toolCallsCount7d: 412 },
  { id: "mcp_c2", clientLabel: "Antigravity — Priya Nair", lastConnectedAt: "2026-08-11T07:40:00Z", toolCallsCount7d: 268 },
  { id: "mcp_c3", clientLabel: "Claude Code — Rohan Mehta", lastConnectedAt: "2026-08-10T21:15:00Z", toolCallsCount7d: 94 },
  { id: "mcp_c4", clientLabel: "Claude Code — Ananya Iyer", lastConnectedAt: "2026-08-09T16:00:00Z", toolCallsCount7d: 31 },
];
