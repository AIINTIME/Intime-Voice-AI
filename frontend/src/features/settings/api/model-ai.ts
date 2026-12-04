import { apiRequest } from "@/lib/api/client";

/** Read only: the LLM models, STT and TTS providers the organization can use (set by the platform's Super Admin), and its agent
 *  limits (backend: routers/ai_preferences.py, GET only from this screen). Nothing here can be chosen or changed. */

export type AiKind = "llm" | "stt" | "tts";

export interface AiOption {
  /** The provider id an agent stores, for example "gemini-2.5-flash" or "sarvam-saaras-v3". */
  id: string;
  label: string;
  provider: string;
}

export interface AiKindPreferences {
  options: AiOption[];
  primary: string | null;
  fallback: string | null;
  /** The saved choice is no longer allocated to the organization. The Admin must choose again. */
  primaryUnavailable: boolean;
  fallbackUnavailable: boolean;
}

export interface AgentLimits {
  /** null: the platform has set no limit for this organization. */
  maxAgents: number | null;
  maxVersionsPerAgent: number | null;
  agentsUsed: number;
}

export interface ModelAiPreferences {
  llm: AiKindPreferences;
  stt: AiKindPreferences;
  tts: AiKindPreferences;
  limits: AgentLimits;
}

export function getModelAi(): Promise<ModelAiPreferences> {
  return apiRequest<ModelAiPreferences>("/api/settings/model-ai");
}
