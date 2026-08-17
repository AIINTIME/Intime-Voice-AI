"use client";

import { AudioWaveform } from "lucide-react";
import { SliderField, TabPanel, SectionHeading, Toggle } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/lib/api/agents";

export function EngineTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();

  return (
    <TabPanel>
      <SectionHeading icon={AudioWaveform}>{t("agentStudio.builder.tabs.engine.sectionTitle", "VAD / Turn Detection")}</SectionHeading>
      <SliderField
        label={t("agentStudio.builder.tabs.engine.bargeInSensitivity", "Barge-in Sensitivity")}
        value={agent.bargeInSensitivity}
        onChange={(v) => onChange({ bargeInSensitivity: v })}
        min={0}
        max={100}
        unit="%"
      />
      <SliderField
        label={t("agentStudio.builder.tabs.engine.endpointingTimeout", "Endpointing Timeout")}
        value={agent.endpointingTimeoutMs}
        onChange={(v) => onChange({ endpointingTimeoutMs: v })}
        min={200}
        max={2000}
        step={50}
        unit="ms"
      />
      <Toggle
        label={t("agentStudio.builder.tabs.engine.echoCancellation", "Echo Cancellation")}
        checked={agent.echoCancellation}
        onChange={(v) => onChange({ echoCancellation: v })}
        description={t(
          "agentStudio.builder.tabs.engine.echoCancellationHint",
          "Suppresses agent audio bleeding back into the caller's mic on speaker-phone calls."
        )}
      />
    </TabPanel>
  );
}
