import { API_BASE_URL } from "@/lib/api/base-url";
import { authFetch } from "@/lib/api/client";

export async function synthesizeSpeech(providerId: string, text: string, voice?: string): Promise<Blob> {
  const res = await authFetch(`${API_BASE_URL}/api/tts/synthesize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ providerId, text, voice }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.blob();
}
