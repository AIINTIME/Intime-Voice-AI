import { apiRequest } from "@/lib/api/client";

export interface ProviderInfo {
  id: string;
  label: string;
  configured: boolean;
  /** True only for a provider with genuine realtime (streaming) support, e.g. Inworld STT. */
  streaming?: boolean;
}

export interface ProviderCatalog {
  llm: ProviderInfo[];
  stt: ProviderInfo[];
  tts: ProviderInfo[];
}

export function getProviderCatalog() {
  return apiRequest<ProviderCatalog>("/api/providers");
}
