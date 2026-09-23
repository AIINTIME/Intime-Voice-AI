import { apiRequest } from "@/lib/api/client";

export interface ProviderInfo {
  id: string;
  label: string;
  configured: boolean;
  /** True only for a provider with genuine realtime (streaming) support, e.g. Inworld STT. */
  streaming?: boolean;
  /** False only for a provider with no livekit-plugins-* package at all (e.g. Smallest AI's
   *  "pulse") — unusable when the agent's realtimeEngine is "livekit". Defaults true. */
  livekitCompatible?: boolean;
}

export interface ProviderCatalog {
  llm: ProviderInfo[];
  stt: ProviderInfo[];
  tts: ProviderInfo[];
}

export function getProviderCatalog() {
  return apiRequest<ProviderCatalog>("/api/providers");
}

export interface VoiceInfo {
  id: string;
  name: string;
  language?: string | null;
  gender?: string | null;
}

/** Voices available within a specific TTS provider's own catalog (e.g. ElevenLabs' voice_ids,
 *  Cartesia's voice UUIDs). An empty array means that provider has no selectable voices — it
 *  always speaks with its own single built-in default. */
export function getTtsVoices(providerId: string) {
  return apiRequest<{ voices: VoiceInfo[] }>(`/api/providers/tts/${encodeURIComponent(providerId)}/voices`);
}
