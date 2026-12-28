import { apiRequest } from "@/lib/api/client";

export type AgentType = "inbound" | "outbound";
export type AgentStatus = "draft" | "active" | "paused";
export type RegressionBadge = "pass" | "fail" | "never-run";
export type ThinkingLevel = "low" | "medium" | "high";
export type SttMode = "transcribe" | "translate" | "verbatim" | "translit" | "codemix";
export type TurnDetectionModel = "none" | "english_vad" | "multilingual_vad" | "vad_only" | "stt_only";
export type NoiseCancellationType = "none" | "ai_coustics_voice_focus" | "rnnoise";
export type DeliveryLevel = "low" | "medium" | "high";

/** One day of the outbound working-hours window. `start`/`end` are "HH:MM" 24h, interpreted in
 *  the agent's `outboundTimezone`. Cross-midnight windows are not supported. */
export interface OutboundHoursEntry {
  day: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
  enabled: boolean;
  start: string;
  end: string;
}

export interface KeyValuePair {
  key: string;
  value: string;
}

export interface CallTransfer {
  name: string;
  description: string;
  destinationMode: "static" | "dynamic";
  phoneNumber: string;
  phoneFormat: "e164" | "raw";
  extension: string;
  handoffMode: "cold" | "warm";
  sipMethod: "invite" | "refer";
  displayedCallerId: "agent" | "caller";
  ringDurationSec: number;
  customSipHeaders: KeyValuePair[];
  talkWhileWaiting: boolean;
  talkWhileWaitingMessage: string;
}

/** One agent's attachment of a Tools-tab webhook tool (see api/tools.ts's ToolRecord for the
 *  reusable definition itself). */
export interface ToolAttachment {
  toolId: string;
  messageBeforeToolRuns: string;
  enabled: boolean;
}

export interface McpServerConfig {
  name: string;
  url: string;
  timeoutMs: number;
  headers: KeyValuePair[];
  messageBeforeToolRuns: string;
  enabled: boolean;
}

export interface KbToolConfig {
  collectionId: string;
  toolDescription: string;
  messageBeforeToolRuns: string;
  resultsPerSearch: number;
  semanticWeight: number;
  keywordWeight: number;
  enabled: boolean;
}

export interface BackgroundAudioConfig {
  audioType: "ambient" | "thinking";
  /** A real BuiltinAudioClip name from api/background-audio.ts's catalog (e.g. "OFFICE_AMBIENCE"). */
  audioClip: string;
  volume: number;
  probability: number;
}

export interface ExtractionField {
  name: string;
  type: "string" | "number" | "boolean" | "single_select" | "array" | "object";
  required: boolean;
  description: string;
  enumValues: string[];
}

export interface AgentRecord {
  id: string;
  name: string;
  client: string | null;
  industry: string | null;
  type: AgentType;
  status: AgentStatus;
  realtimeEngine: "custom" | "livekit";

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

  // LLM advanced configuration
  llmThinkingEnabled: boolean;
  llmThinkingLevel: ThinkingLevel;
  llmFallbackTemperature: number;
  llmFallbackMaxTokens: number;
  llmFallbackReasoningEffort: ThinkingLevel;

  // STT tab
  sttPrimary: string | null;
  sttFallback: string | null;
  sttLanguage: string | null;

  // STT advanced configuration
  sttLanguageHints: string[];
  sttStrictLanguageHints: boolean;
  sttFallbackLanguage: string;
  sttFallbackMode: SttMode;
  sttFallbackPrompt: string | null;

  // TTS tab
  ttsPrimaryVoice: string | null;
  ttsFallbackVoice: string | null;
  /** The specific voice within ttsPrimaryVoice's vendor catalog — null uses that provider's built-in default. */
  ttsPrimaryVoiceId: string | null;
  /** Same, for ttsFallbackVoice. */
  ttsFallbackVoiceId: string | null;

  // TTS advanced configuration
  ttsSpeakingRate: number;
  ttsTemperature: number;
  ttsFallbackLanguage: string | null;
  ttsEmotions: string[];

  // Engine tab
  turnDetectionModel: TurnDetectionModel;
  bargeInSensitivity: number;
  endpointingTimeoutMs: number;
  echoCancellation: boolean;
  endpointingMode: "fixed" | "dynamic";
  endpointingMinMs: number;
  endpointingMaxMs: number;
  waitForMoreInput: boolean;

  // Interruption handling
  adaptiveInterruption: boolean;
  interruptionMinDurationSec: number;
  interruptionMinWords: number;

  // Seconds of continuous caller silence before the agent reprompts ("Are you still there?")
  callerSilenceTimeoutS: number;

  // Noise cancellation
  noiseCancellationType: NoiseCancellationType;
  noiseCancellationLevel: number;

  // Delivery Style — no real LLM/TTS provider has a "formality"/"assertiveness"/"verbosity" API
  // parameter; each level deterministically expands into a fixed coaching sentence appended to
  // the system prompt server-side (app/livekit/agent_session.py::_apply_delivery_style).
  formalityLevel: DeliveryLevel;
  assertivenessLevel: DeliveryLevel;
  verbosityLevel: DeliveryLevel;

  // Spoken style — appends a fixed "speak like a phone counsellor" block to the system prompt, after
  // Delivery Style (backend app/livekit/agent_session.py::_apply_spoken_style). Off by default.
  spokenStyleEnabled: boolean;

  // Expressive voice — emotion/delivery tags the voice speaks as expression (Inworld TTS 2, Cartesia,
  // Soniox) or a plain-English steering note (OpenAI GPT-4o mini TTS). Off by default; a no-op for
  // other voices (backend app/livekit/expressive.py).
  expressiveEnabled: boolean;
  /** OpenAI GPT-4o mini TTS only: the delivery note. Empty = a built-in default. */
  ttsStyleNote: string | null;

  // Thinking phrases — a short spoken filler ("Hmm, one second…") played only while a slow
  // Knowledge Base search is still running; wording follows the agent's language, Formality and
  // Verbosity (backend app/livekit/thinking_phrases.py). Custom phrases override the built-in ones.
  thinkingPhrasesEnabled: boolean;
  thinkingPhrasesCustom: string[];

  // Call tab
  callingHoursStart: string | null;
  callingHoursEnd: string | null;
  requireDndScrub: boolean;
  sipTrunkId: string | null;

  // Outbound working hours
  restrictOutboundWindow: boolean;
  outboundTimezone: string;
  outboundHours: OutboundHoursEntry[] | null;

  // Post-Call Analysis / routing
  extractionSchema: ExtractionField[] | null;
  analysisSystemPrompt: string | null;
  agentPromptSummary: string | null;
  inboundRoutes: Record<string, unknown>[] | null;

  // Transfers tab
  callTransfers: CallTransfer[] | null;

  // Tools tab
  toolConfigs: ToolAttachment[] | null;
  mcpServers: McpServerConfig[] | null;
  kbTools: KbToolConfig[] | null;

  // Advanced Analytics tab
  advancedAnalyticsEnabled: boolean;
  defaultEvaluatorId: string | null;
  autoEvaluateCalls: boolean;
  evaluationSamplePercentage: number;
  evaluationMinCallDurationSec: number;
  autoEvaluatePlaygroundSessions: boolean;

  // Wizard conversation fields
  welcomeMessage: string | null;
  guardrails: string | null;
  conversationFlow: unknown[] | null;
  closingLine: string | null;
  hangupPrompt: string | null;

  // Background Audio tab. No enabled flag — an empty backgroundAudioConfigs list is itself "off".
  backgroundAudioUrl: string | null;
  backgroundAudioVolume: number;
  backgroundAudioConfigs: BackgroundAudioConfig[] | null;

  liveVersion: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Set only for an agent in the Recycle bin. */
  deletedAt?: string | null;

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
  /** true: the Recycle bin (agents deleted but not yet deleted permanently). */
  trash?: boolean;
  page?: number;
  pageSize?: number;
}

export function listAgents(params: AgentListParams = {}): Promise<AgentListResponse> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.client) query.set("client", params.client);
  if (params.status) query.set("status", params.status);
  if (params.trash) query.set("trash", "true");
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("page_size", String(params.pageSize));

  const qs = query.toString();
  return apiRequest<AgentListResponse>(`/api/agents${qs ? `?${qs}` : ""}`);
}

/** Real, distinct Agent.primary_language values actually set in the builder — empty until
 *  someone sets one (see basic-settings-tab.tsx's Primary Language field). */
export function getAgentLanguages(): Promise<string[]> {
  return apiRequest<string[]>(`/api/agents/languages`);
}

export function getAgent(id: string) {
  return apiRequest<AgentRecord>(`/api/agents/${id}`);
}

export type AgentCreateInput = Partial<AgentRecord> & { name: string };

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
  "llmThinkingEnabled",
  "llmThinkingLevel",
  "llmFallbackTemperature",
  "llmFallbackMaxTokens",
  "llmFallbackReasoningEffort",
  "sttPrimary",
  "sttFallback",
  "sttLanguage",
  "sttLanguageHints",
  "sttStrictLanguageHints",
  "sttFallbackLanguage",
  "sttFallbackMode",
  "sttFallbackPrompt",
  "ttsPrimaryVoice",
  "ttsFallbackVoice",
  "ttsPrimaryVoiceId",
  "ttsFallbackVoiceId",
  "ttsSpeakingRate",
  "ttsTemperature",
  "ttsFallbackLanguage",
  "ttsEmotions",
  "turnDetectionModel",
  "bargeInSensitivity",
  "endpointingTimeoutMs",
  "echoCancellation",
  "endpointingMode",
  "endpointingMinMs",
  "endpointingMaxMs",
  "waitForMoreInput",
  "adaptiveInterruption",
  "interruptionMinDurationSec",
  "interruptionMinWords",
  "callerSilenceTimeoutS",
  "noiseCancellationType",
  "noiseCancellationLevel",
  "formalityLevel",
  "assertivenessLevel",
  "verbosityLevel",
  "spokenStyleEnabled",
  "expressiveEnabled",
  "ttsStyleNote",
  "thinkingPhrasesEnabled",
  "thinkingPhrasesCustom",
  "callingHoursStart",
  "callingHoursEnd",
  "requireDndScrub",
  "sipTrunkId",
  "restrictOutboundWindow",
  "outboundTimezone",
  "outboundHours",
  "extractionSchema",
  "analysisSystemPrompt",
  "agentPromptSummary",
  "inboundRoutes",
  "callTransfers",
  "toolConfigs",
  "mcpServers",
  "kbTools",
  "advancedAnalyticsEnabled",
  "defaultEvaluatorId",
  "autoEvaluateCalls",
  "evaluationSamplePercentage",
  "evaluationMinCallDurationSec",
  "autoEvaluatePlaygroundSessions",
  "welcomeMessage",
  "guardrails",
  "conversationFlow",
  "closingLine",
  "hangupPrompt",
  "backgroundAudioUrl",
  "backgroundAudioVolume",
  "backgroundAudioConfigs",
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

const toSnake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** One value in a form that two sides can compare: null and undefined are the same, a number sent as text equals the number,
 *  and objects compare by content whatever the order of their keys. */
function comparable(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return JSON.stringify(Number(value));
  if (Array.isArray(value)) return `[${value.map(comparable).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${comparable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const toCamel = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** The agent as a published version holds it: the stored snapshot (snake_case keys) laid over the current record, for display. */
export function applySnapshot(base: AgentRecord, snapshot: Record<string, unknown>): AgentRecord {
  const out: Record<string, unknown> = { ...base };
  for (const key of WRITABLE_AGENT_KEYS) {
    const snakeKey = toSnake(key);
    if (snakeKey in snapshot) out[key] = snapshot[snakeKey];
  }
  // Call transfers are the one nested list a snapshot stores in snake_case.
  if (Array.isArray(out.callTransfers)) {
    out.callTransfers = out.callTransfers.map((item: Record<string, unknown>) => Object.fromEntries(Object.entries(item).map(([k, v]) => [toCamel(k), v])));
  }
  return out as unknown as AgentRecord;
}

/** True when the draft differs from a published version's stored snapshot (the snapshot uses snake_case keys, the draft camelCase).
 *  Only the fields the builder can write are compared. When in doubt it answers true, so a real change is never mistaken for "no change". */
export function differsFromSnapshot(draft: AgentRecord, snapshot: Record<string, unknown>): boolean {
  return WRITABLE_AGENT_KEYS.some((key) => {
    const snakeKey = toSnake(key);
    if (!(snakeKey in snapshot)) return draft[key] !== null && draft[key] !== undefined;
    return comparable(draft[key]) !== comparable(snapshot[snakeKey]);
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
    client: null,
    industry: null,
    type: "inbound",
    status: "draft",
    realtimeEngine: "custom",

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

    llmThinkingEnabled: false,
    llmThinkingLevel: "low",
    llmFallbackTemperature: 0.5,
    llmFallbackMaxTokens: 2048,
    llmFallbackReasoningEffort: "low",

    sttPrimary: null,
    sttFallback: null,
    sttLanguage: null,

    sttLanguageHints: [],
    sttStrictLanguageHints: false,
    sttFallbackLanguage: "unknown",
    sttFallbackMode: "transcribe",
    sttFallbackPrompt: null,

    ttsPrimaryVoice: null,
    ttsFallbackVoice: null,
    ttsPrimaryVoiceId: null,
    ttsFallbackVoiceId: null,

    ttsSpeakingRate: 1.0,
    ttsTemperature: 1.0,
    ttsFallbackLanguage: null,
    ttsEmotions: [],

    turnDetectionModel: "multilingual_vad",
    bargeInSensitivity: 50,
    endpointingTimeoutMs: 700,
    echoCancellation: true,
    endpointingMode: "fixed",
    endpointingMinMs: 500,
    endpointingMaxMs: 3000,
    waitForMoreInput: false,

    adaptiveInterruption: false,
    interruptionMinDurationSec: 1.0,
    interruptionMinWords: 3,
    callerSilenceTimeoutS: 15.0,

    noiseCancellationType: "none",
    noiseCancellationLevel: 80,

    formalityLevel: "medium",
    assertivenessLevel: "medium",
    verbosityLevel: "medium",

    spokenStyleEnabled: false,
    expressiveEnabled: false,
    ttsStyleNote: null,
    thinkingPhrasesEnabled: false,
    thinkingPhrasesCustom: [],

    callingHoursStart: null,
    callingHoursEnd: null,
    requireDndScrub: true,
    sipTrunkId: null,

    restrictOutboundWindow: false,
    outboundTimezone: "Asia/Kolkata",
    outboundHours: null,

    extractionSchema: null,
    analysisSystemPrompt: null,
    agentPromptSummary: null,
    inboundRoutes: null,

    callTransfers: null,

    toolConfigs: null,
    mcpServers: null,
    kbTools: null,

    advancedAnalyticsEnabled: false,
    defaultEvaluatorId: null,
    autoEvaluateCalls: false,
    evaluationSamplePercentage: 100,
    evaluationMinCallDurationSec: 0,
    autoEvaluatePlaygroundSessions: false,

    welcomeMessage: null,
    guardrails: null,
    conversationFlow: null,
    closingLine: null,
    hangupPrompt: null,

    backgroundAudioUrl: null,
    backgroundAudioVolume: 0.3,
    backgroundAudioConfigs: null,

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

/** Takes an agent out of the Recycle bin. Refused (409) while the company is at its agent limit. */
export function restoreAgent(id: string) {
  return apiRequest<AgentRecord>(`/api/agents/${id}/restore`, { method: "POST" });
}

/** Deletes an agent that is in the Recycle bin for good. It cannot be undone. Calls, campaigns and test chats stay as "Deleted agent". */
export function deleteAgentPermanently(id: string) {
  return apiRequest<void>(`/api/agents/${id}/permanent`, { method: "DELETE" });
}

/** What the platform allows this company (all its users together) and how much it has used. Both maximums are null when `enforced` is false. */
export interface AgentLimits {
  enforced: boolean;
  maxAgents: number | null;
  maxVersionsPerAgent: number | null;
  agentsUsed: number;
}

export function getAgentLimits() {
  return apiRequest<AgentLimits>("/api/agents/limits");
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

export interface AgentVersionSummary {
  id: string;
  versionNumber: number;
  notes: string | null;
  createdAt: string;
  isLive: boolean;
}

export interface AgentVersionDetail extends AgentVersionSummary {
  snapshot: Record<string, unknown>;
}

export function listAgentVersions(agentId: string) {
  return apiRequest<{ versions: AgentVersionSummary[] }>(`/api/agents/${agentId}/versions`);
}

export function getAgentVersion(agentId: string, versionNumber: number) {
  return apiRequest<AgentVersionDetail>(`/api/agents/${agentId}/versions/${versionNumber}`);
}

/** `replaceVersions`: the oldest version(s) confirmed for permanent deletion when the agent is at its version limit. */
export function publishAgentVersion(agentId: string, notes: string | null, replaceVersions?: number[]) {
  return apiRequest<AgentVersionSummary>(`/api/agents/${agentId}/versions`, {
    method: "POST",
    body: JSON.stringify({ notes, replaceVersions }),
  });
}

/** Frees a place under the versions-per-agent limit. The live version cannot be deleted (409). */
export function deleteAgentVersion(agentId: string, versionNumber: number) {
  return apiRequest<void>(`/api/agents/${agentId}/versions/${versionNumber}`, { method: "DELETE" });
}

export function revertAgentVersion(agentId: string, versionNumber: number) {
  return apiRequest<AgentRecord>(`/api/agents/${agentId}/versions/${versionNumber}/revert`, { method: "POST" });
}

export interface TestChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface TestChatResponse {
  reply: string;
  usedVersion: number | null;
  llmProvider: string | null;
  sessionId: string;
}

export function testAgentChat(agentId: string, messages: TestChatMessage[], sessionId?: string | null) {
  return apiRequest<TestChatResponse>(`/api/agents/${agentId}/test-chat`, {
    method: "POST",
    body: JSON.stringify({ messages, sessionId: sessionId ?? null }),
  });
}

export interface PlaygroundSessionSummary {
  id: string;
  messageCount: number;
  preview: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlaygroundSessionDetail extends PlaygroundSessionSummary {
  messages: TestChatMessage[];
}

export function listPlaygroundSessions(agentId: string) {
  return apiRequest<{ sessions: PlaygroundSessionSummary[] }>(`/api/agents/${agentId}/playground-sessions`);
}

export function getPlaygroundSession(agentId: string, sessionId: string) {
  return apiRequest<PlaygroundSessionDetail>(`/api/agents/${agentId}/playground-sessions/${sessionId}`);
}

export function deletePlaygroundSession(agentId: string, sessionId: string) {
  return apiRequest<void>(`/api/agents/${agentId}/playground-sessions/${sessionId}`, { method: "DELETE" });
}

export interface TestCallTokenResponse {
  url: string;
  token: string;
  roomName: string;
}

/** Real-time VOICE test of the agent's published config — connects the browser to a real
 *  LiveKit room (WebRTC, no phone/SIP leg) with the production worker dispatched into it, so it
 *  sounds and behaves exactly like a real call. See backend app/routers/agents.py::
 *  create_test_call_token. */
export function createTestCallToken(agentId: string) {
  return apiRequest<TestCallTokenResponse>(`/api/agents/${agentId}/test-call/token`, {
    method: "POST",
  });
}
