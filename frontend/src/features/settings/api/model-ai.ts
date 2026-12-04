import { apiRequest } from "@/lib/api/client";

/** Admin-only: what the organization may use for LLM, STT and TTS (set by the platform's Super Admin) and the Admin's chosen
 *  defaults (backend: routers/ai_preferences.py). The Admin only picks from the options the server returns. */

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

export const AI_KINDS: AiKind[] = ["llm", "stt", "tts"];

export function getModelAi(): Promise<ModelAiPreferences> {
  return apiRequest<ModelAiPreferences>("/api/settings/model-ai");
}

export function saveModelAi(kind: AiKind, primary: string, fallback: string | null): Promise<ModelAiPreferences> {
  return apiRequest<ModelAiPreferences>("/api/settings/model-ai", {
    method: "PUT",
    body: JSON.stringify({ kind, primary, fallback }),
  });
}
