import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { ApiError } from "@/lib/api/client";

/**
 * The platform (the Super Admin application) can lower an agent builder tab or button to View for a whole company, the Admin
 * included. These are the keys it uses (the same as backend/app/models/catalogue.py::CAP_ITEMS) and the settings each tab owns
 * (the same as backend/app/models/agent_tabs.py::TAB_FIELDS, in camelCase).
 *
 * This only decides what to SHOW and what to send. The server is the lock: it refuses a change to a View tab even from a direct
 * call, so a wrong entry here can never give anyone more than the platform allows.
 */
export const AGENTS_SUB = "agent_studio.agents";

export const TAB_CAP = {
  "Basic Settings": "agent_studio.agents.tab.basic_settings",
  "Voice & Models": "agent_studio.agents.tab.voice_models",
  "Tools": "agent_studio.agents.tab.tools",
  "Transfers": "agent_studio.agents.tab.transfers",
  "Advanced Settings": "agent_studio.agents.tab.advanced_settings",
  "Background Audio": "agent_studio.agents.tab.background_audio",
  "Post-Call Analysis": "agent_studio.agents.tab.post_call_analysis",
  "Advanced Analytics": "agent_studio.agents.tab.advanced_analytics",
} as const;

export type CappableTab = keyof typeof TAB_CAP;

export const ACTION_CAP = {
  test: "agent_studio.agents.action.test_agent",
  /** Publish, Unpublish and the status menu are one control for the platform. */
  publish: "agent_studio.agents.action.publish",
  revert: "agent_studio.agents.action.revert_version",
  newAgent: "agent_studio.agents.action.new_agent",
  /** Changing the agent name, category or client. Not the other settings. */
  editDetails: "agent_studio.agents.action.edit_details",
  deleteAgent: "agent_studio.agents.action.delete_agent",
  newTool: "agent_studio.tools.action.new_tool",
  editTool: "agent_studio.tools.action.edit_tool",
  deleteTool: "agent_studio.tools.action.delete_tool",
  testTool: "agent_studio.tools.action.test_tool",
  newCollection: "agent_studio.knowledge_base.action.new_collection",
  deleteCollection: "agent_studio.knowledge_base.action.delete_collection",
  uploadDocuments: "agent_studio.knowledge_base.action.upload_documents",
  deleteDocuments: "agent_studio.knowledge_base.action.delete_documents",
  newScenario: "agent_studio.regression_tests.action.new_scenario",
  buildScenario: "agent_studio.regression_tests.action.build_scenario",
  deleteScenario: "agent_studio.regression_tests.action.delete_scenario",
  runSuite: "agent_studio.regression_tests.action.run_suite",
} as const;

export const TOOLS_SUB = "agent_studio.tools";
export const KNOWLEDGE_SUB = "agent_studio.knowledge_base";
export const REGRESSION_SUB = "agent_studio.regression_tests";

type WritableKey = keyof AgentRecord;

/** The settings each tab saves. A setting in no tab (name, category, type, telephony links) follows the Agents sub-page only. */
export const TAB_FIELDS: Record<CappableTab, readonly WritableKey[]> = {
  "Basic Settings": [
    "systemPrompt", "primaryLanguage", "languages", "gender", "tone", "callGoal", "personaName", "personaTone",
    "designation", "companyName", "companyDescription",
    "welcomeMessage", "guardrails", "conversationFlow", "closingLine", "hangupPrompt",
  ],
  "Voice & Models": [
    "llmPrimary", "llmFallback", "temperature", "maxTokens", "llmThinkingEnabled", "llmThinkingLevel",
    "llmFallbackTemperature", "llmFallbackMaxTokens", "llmFallbackReasoningEffort",
    "sttPrimary", "sttFallback", "sttLanguage", "sttLanguageHints", "sttStrictLanguageHints",
    "sttFallbackLanguage", "sttFallbackMode", "sttFallbackPrompt",
    "ttsPrimaryVoice", "ttsFallbackVoice", "ttsPrimaryVoiceId", "ttsFallbackVoiceId",
    "ttsSpeakingRate", "ttsTemperature", "ttsFallbackLanguage", "ttsEmotions",
  ],
  "Tools": ["toolConfigs", "mcpServers", "kbTools"],
  "Transfers": ["callTransfers"],
  "Advanced Settings": [
    "turnDetectionModel", "bargeInSensitivity", "endpointingTimeoutMs", "echoCancellation", "endpointingMode",
    "endpointingMinMs", "endpointingMaxMs", "waitForMoreInput", "adaptiveInterruption",
    "interruptionMinDurationSec", "interruptionMinWords", "callerSilenceTimeoutS",
    "noiseCancellationType", "noiseCancellationLevel",
    "pauseResumeEnabled", "acksEnabled", "interruptionRecoveryEnabled", "kbMinScore", "kbNoMatchRuleEnabled",
    "formalityLevel", "assertivenessLevel", "verbosityLevel", "spokenStyleEnabled", "expressiveEnabled", "ttsStyleNote",
    "thinkingPhrasesEnabled", "thinkingPhrasesCustom",
    "callingHoursStart", "callingHoursEnd", "requireDndScrub", "restrictOutboundWindow", "outboundTimezone", "outboundHours",
  ],
  "Background Audio": ["backgroundAudioConfigs", "backgroundAudioUrl", "backgroundAudioVolume"],
  "Post-Call Analysis": ["extractionSchema", "analysisSystemPrompt", "agentPromptSummary"],
  "Advanced Analytics": [
    "advancedAnalyticsEnabled", "defaultEvaluatorId", "autoEvaluateCalls", "evaluationSamplePercentage",
    "evaluationMinCallDurationSec", "autoEvaluatePlaygroundSessions",
  ],
};

/** The tabs from `tabs` that the platform lowered to View, given the company's capped keys. */
export function cappedTabs(caps: readonly string[]): CappableTab[] {
  return (Object.keys(TAB_CAP) as CappableTab[]).filter((tab) => caps.includes(TAB_CAP[tab]));
}

/** The payload without the settings of tabs at View: they are not sent, so the server has nothing to refuse and nothing of a
 *  locked tab can change. (On create the server starts them at its defaults anyway.) */
export function withoutCappedFields<T extends object>(payload: T, caps: readonly string[]): T {
  const out: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
  for (const tab of cappedTabs(caps)) for (const field of TAB_FIELDS[tab]) delete out[field];
  return out as T;
}

/** The server's reason for a refusal ("Voice & Models is set to View only for your organization."), or null if the error is
 *  anything else. The API sends `{"detail": "...", "code": "access_view_only"}`; an older server sends only the detail. */
export function viewOnlyReason(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 403) return null;
  try {
    const body = JSON.parse(err.message) as { detail?: unknown; code?: unknown };
    const detail = typeof body.detail === "string" ? body.detail : "";
    if (body.code === "access_view_only") return detail.includes("View only") ? detail : "This is set to View only for your organization.";
    return detail.includes("View only") ? detail : null;
  } catch {
    return null;
  }
}
