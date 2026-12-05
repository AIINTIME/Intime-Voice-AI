import { apiRequest } from "@/lib/api/client";

/** Read only: the LLM models, STT and TTS providers the organization can use (set by the platform's Super Admin), and its agent
 *  limits (backend: routers/ai_preferences.py, GET only, read live from the Super Admin's allocations on every call). Nothing here can be chosen or changed. */

export type AiKind = "llm" | "stt" | "tts";

export interface AiOption {
  /** The provider id an agent stores, for example "gemini-2.5-flash" or "sarvam-saaras-v3". A model that is not mapped yet
   *  has a "<provider>:<model>" id. */
  id: string;
  label: string;
  provider: string;
}

export interface AiKindPreferences {
  options: AiOption[];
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
