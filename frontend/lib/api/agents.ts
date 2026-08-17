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
