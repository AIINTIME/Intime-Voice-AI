import { apiRequest } from "@/lib/api/client";

export type AgentType = "inbound" | "outbound";
export type AgentStatus = "draft" | "active" | "paused";
export type RegressionBadge = "pass" | "fail" | "never-run";

export interface AgentRecord {
  id: string;
  name: string;
  client: string;
  industry: string | null;
  type: AgentType;
  status: AgentStatus;

  // Wizard identity fields
  designation: string | null;
  companyName: string | null;
  companyDescription: string | null;
  languages: string[];
  primaryLanguage: string | null;
  gender: string | null;
  tone: string[];
  callGoal: string | null;

  // Prompt tab
  systemPrompt: string | null;
  personaName: string | null;
  personaTone: string | null;

  // LLM tab
  llmPrimary: string | null;
  llmFallback: string | null;
  temperature: number;
  maxTokens: number;

  // STT tab
  sttPrimary: string | null;
  sttFallback: string | null;
  sttLanguage: string | null;

  // TTS tab
  ttsPrimaryVoice: string | null;
  ttsFallbackVoice: string | null;

  // Engine tab
  bargeInSensitivity: number;
  endpointingTimeoutMs: number;
  echoCancellation: boolean;
  endpointingMode: "fixed" | "dynamic";
  endpointingMinMs: number;
  endpointingMaxMs: number;
  waitForMoreInput: boolean;

  // Call tab
  callingHoursStart: string | null;
  callingHoursEnd: string | null;
  requireDndScrub: boolean;
  sipTrunkId: string | null;

  // Extractions / routing
  extractionSchema: Record<string, unknown>[] | null;
  inboundRoutes: Record<string, unknown>[] | null;

  // Wizard conversation fields
  welcomeMessage: string | null;
  guardrails: string | null;
  conversationFlow: unknown[] | null;
  closingLine: string | null;
  hangupPrompt: string | null;

  // Background Audio tab
  backgroundAudioEnabled: boolean;
  backgroundAudioUrl: string | null;
  backgroundAudioVolume: number;

  liveVersion: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;

  currentPublishedVersion: string | null;
  latestDraftVersion: string;
  latestRegressionResult: RegressionBadge;

  // Server-managed — set via attach/detachKnowledgeCollection, not through PATCH.
  knowledgeCollectionIds: string[];
}

export interface AgentListResponse {
  agents: AgentRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AgentListParams {
  search?: string;
  client?: string;
  status?: AgentStatus;
  page?: number;
  pageSize?: number;
}

export function listAgents(params: AgentListParams = {}): Promise<AgentListResponse> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.client) query.set("client", params.client);
  if (params.status) query.set("status", params.status);
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("page_size", String(params.pageSize));

  const qs = query.toString();
  return apiRequest<AgentListResponse>(`/api/agents${qs ? `?${qs}` : ""}`);
}

export function getAgent(id: string) {
  return apiRequest<AgentRecord>(`/api/agents/${id}`);
}

export type AgentCreateInput = Partial<AgentRecord> & { name: string; client: string };

/** Every column the client is allowed to write. The rest (`id`, `status`, `liveVersion`,
 *  `publishedAt`, timestamps, and the three derived version/regression fields) are owned by
 *  the server and are never sent back to it. */
export const WRITABLE_AGENT_KEYS = [
  "name",
  "client",
  "industry",
  "type",
  "designation",
  "companyName",
  "companyDescription",
  "languages",
  "primaryLanguage",
  "gender",
  "tone",
  "callGoal",
  "systemPrompt",
  "personaName",
  "personaTone",
  "llmPrimary",
  "llmFallback",
  "temperature",
  "maxTokens",
  "sttPrimary",
  "sttFallback",
  "sttLanguage",
  "ttsPrimaryVoice",
  "ttsFallbackVoice",
  "bargeInSensitivity",
  "endpointingTimeoutMs",
  "echoCancellation",
  "endpointingMode",
  "endpointingMinMs",
  "endpointingMaxMs",
  "waitForMoreInput",
  "callingHoursStart",
  "callingHoursEnd",
  "requireDndScrub",
  "sipTrunkId",
  "extractionSchema",
  "inboundRoutes",
  "welcomeMessage",
  "guardrails",
  "conversationFlow",
  "closingLine",
  "hangupPrompt",
  "backgroundAudioEnabled",
  "backgroundAudioUrl",
  "backgroundAudioVolume",
] as const satisfies readonly (keyof AgentRecord)[];

/** Strips the server-owned fields so both POST and PATCH send only what they may write. */
export function toWritablePayload(agent: AgentRecord): AgentCreateInput {
  const out: Record<string, unknown> = {};
  for (const key of WRITABLE_AGENT_KEYS) out[key] = agent[key];
  return out as AgentCreateInput;
}

/** True when the builder's local draft differs from what the server last confirmed.
 *  Only writable fields count — `updatedAt` and friends move on their own after a save
 *  and would otherwise leave the form permanently "dirty". */
export function hasUnsavedChanges(draft: AgentRecord, saved: AgentRecord): boolean {
  return WRITABLE_AGENT_KEYS.some((key) => {
    const a = draft[key];
    const b = saved[key];
    if (a === b) return false;
    // Arrays (languages, tone) and the JSON columns are compared by value, not identity.
    if (a && b && typeof a === "object" && typeof b === "object") {
      return JSON.stringify(a) !== JSON.stringify(b);
    }
    return true;
  });
}

/** An unsaved, in-memory agent. `id: ""` marks it as "not persisted yet" — the builder holds
 *  it entirely client-side until the user clicks Save, so browsing the tabs no longer leaves a
 *  blank row behind. Defaults mirror the `agents` table's server_defaults. */
export function draftAgent(): AgentRecord {
  const now = new Date().toISOString();
  return {
    id: "",
    name: "",
    client: "",
    industry: null,
    type: "inbound",
    status: "draft",

    designation: null,
    companyName: null,
    companyDescription: null,
    languages: [],
    primaryLanguage: null,
    gender: null,
    tone: [],
    callGoal: null,

    systemPrompt: null,
    personaName: null,
    personaTone: null,

    llmPrimary: null,
    llmFallback: null,
    temperature: 0.3,
    maxTokens: 512,

    sttPrimary: null,
    sttFallback: null,
    sttLanguage: null,

    ttsPrimaryVoice: null,
    ttsFallbackVoice: null,

    bargeInSensitivity: 50,
    endpointingTimeoutMs: 700,
    echoCancellation: true,
    endpointingMode: "fixed",
    endpointingMinMs: 500,
    endpointingMaxMs: 3000,
    waitForMoreInput: false,

    callingHoursStart: null,
    callingHoursEnd: null,
    requireDndScrub: true,
    sipTrunkId: null,

    extractionSchema: null,
    inboundRoutes: null,

    welcomeMessage: null,
    guardrails: null,
    conversationFlow: null,
    closingLine: null,
    hangupPrompt: null,

    backgroundAudioEnabled: false,
    backgroundAudioUrl: null,
    backgroundAudioVolume: 0.3,

    liveVersion: 1,
    publishedAt: null,
    createdAt: now,
    updatedAt: now,

    currentPublishedVersion: null,
    latestDraftVersion: "v1",
    latestRegressionResult: "never-run",
    knowledgeCollectionIds: [],
  };
}

export function createAgent(input: AgentCreateInput) {
  return apiRequest<AgentRecord>("/api/agents", { method: "POST", body: JSON.stringify(input) });
}

export function updateAgent(id: string, input: Partial<AgentRecord>) {
  return apiRequest<AgentRecord>(`/api/agents/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function updateAgentStatus(id: string, status: AgentStatus) {
  return apiRequest<AgentRecord>(`/api/agents/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
}

export function deleteAgent(id: string) {
  return apiRequest<void>(`/api/agents/${id}`, { method: "DELETE" });
}

export interface AgentAnalytics {
  totalCalls: number;
  answeredCalls: number;
  avgDurationSec: number | null;
  lastCallAt: string | null;
  dispositionBreakdown: Record<string, number>;
}

export function getAgentAnalytics(id: string) {
  return apiRequest<AgentAnalytics>(`/api/agents/${id}/analytics`);
}

export function listAgentKnowledgeCollections(agentId: string) {
  return apiRequest<string[]>(`/api/agents/${agentId}/knowledge-collections`);
}

export function attachKnowledgeCollection(agentId: string, collectionId: string) {
  return apiRequest<void>(`/api/agents/${agentId}/knowledge-collections/${collectionId}`, { method: "POST" });
}

export function detachKnowledgeCollection(agentId: string, collectionId: string) {
  return apiRequest<void>(`/api/agents/${agentId}/knowledge-collections/${collectionId}`, { method: "DELETE" });
}
