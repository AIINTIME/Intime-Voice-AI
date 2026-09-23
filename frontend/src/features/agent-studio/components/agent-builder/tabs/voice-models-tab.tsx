"use client";

import { Radio } from "lucide-react";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { Field, LabeledSelect, SectionHeading, SectionHint, TabPanel } from "./shared";
import { LlmTab } from "./llm-tab";
import { SttTab } from "./stt-tab";
import { TtsTab } from "./tts-tab";

function EngineTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return (
    <TabPanel>
      <SectionHeading icon={Radio}>Realtime Engine</SectionHeading>
      <SectionHint>Which call-orchestration engine this agent runs on.</SectionHint>
      <Field label="Engine">
        <LabeledSelect
          value={agent.realtimeEngine}
          onChange={(v) => onChange({ realtimeEngine: v })}
          options={[
            { value: "custom", label: "Custom" },
            { value: "livekit", label: "LiveKit" },
          ]}
        />
      </Field>
    </TabPanel>
  );
}

export function VoiceModelsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return (
    <div className="flex flex-col divide-y divide-ink/10 dark:divide-white/10">
      <EngineTab agent={agent} onChange={onChange} />
      <LlmTab agent={agent} onChange={onChange} />
      <SttTab agent={agent} onChange={onChange} />
      <TtsTab agent={agent} onChange={onChange} />
    </div>
  );
}
