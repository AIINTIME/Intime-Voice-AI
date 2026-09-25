import { apiRequest } from "@/lib/api/client";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type BackgroundAudioCategory = "ambient" | "thinking";

export interface BackgroundAudioClip {
  name: string;
  label: string;
  category: BackgroundAudioCategory;
}

export function listBackgroundAudioClips() {
  return apiRequest<{ clips: BackgroundAudioClip[] }>("/api/background-audio/clips").then((r) => r.clips);
}

/** The same real bundled clip file a live call plays — used as an <audio> src for the builder's
 *  Preview button, so previewing plays the actual sound, not a placeholder. */
export function backgroundAudioClipUrl(name: string): string {
  return `${API_BASE_URL}/api/background-audio/clips/${encodeURIComponent(name)}`;
}
