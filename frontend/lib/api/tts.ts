const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function synthesizeSpeech(providerId: string, text: string, voice?: string): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/tts/synthesize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ providerId, text, voice }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.blob();
}
