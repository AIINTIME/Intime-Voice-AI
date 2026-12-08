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

/** One option in the Provider then Model pickers. For an LLM, `id` is the model's id in the Super Admin's registry; for STT and TTS it is the
 *  version code an agent saves (for example "deepgram-nova-3"). `configured: false` means it is shown greyed out, with `reason`. */
export interface AllocatedModel {
  id: string;
  label: string;
  configured: boolean;
  reason: string | null;
}

export interface AllocatedProvider {
  id: string;
  name: string;
  models: AllocatedModel[];
}

export interface AllocatedCatalog {
  llm: AllocatedProvider[];
  stt: AllocatedProvider[];
  tts: AllocatedProvider[];
}

/** The models the platform allocated to the signed-in company, grouped by provider. Read from the database, never from a hardcoded list. */
export function getAllocatedCatalog() {
  return apiRequest<AllocatedCatalog>("/api/providers/allocated");
}

/** The same models as one flat list ("Provider, Model"), for code that works on single options (duplicate-fallback guard, sample list). */
export function flattenAllocated(providers: AllocatedProvider[]) {
  return providers.flatMap((p) => p.models.map((m) => ({ id: m.id, label: `${p.name}, ${m.label}`, configured: m.configured })));
}
