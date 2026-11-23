import { apiRequest } from "@/lib/api/client";

export interface LLMGenerateInput {
  providerId: string;
  systemPrompt?: string;
  messages: { role: "user" | "assistant"; content: string }[];
  temperature?: number;
  maxTokens?: number;
}

export function generateLLMReply(input: LLMGenerateInput) {
  return apiRequest<{ reply: string }>("/api/llm/generate", { method: "POST", body: JSON.stringify(input) });
}
