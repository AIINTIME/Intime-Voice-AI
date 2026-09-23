"use client";

import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { LlmTab } from "./llm-tab";
import { SttTab } from "./stt-tab";
import { TtsTab } from "./tts-tab";

export function VoiceModelsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return (
    <div className="flex flex-col divide-y divide-ink/10 dark:divide-white/10">
      <LlmTab agent={agent} onChange={onChange} />
      <SttTab agent={agent} onChange={onChange} />
      <TtsTab agent={agent} onChange={onChange} />
    </div>
  );
}
