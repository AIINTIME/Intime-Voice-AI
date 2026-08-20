"use client";

import { AudioWaveform } from "lucide-react";
import { Field, Select, SliderField, TabPanel, SectionHeading, Toggle } from "./shared";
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
  const isDynamic = agent.endpointingMode === "dynamic";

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

      <Field label={t("agentStudio.builder.tabs.engine.endpointingMode", "Endpointing Mode")}>
        <Select
          value={agent.endpointingMode}
          onChange={(v) => onChange({ endpointingMode: v as "fixed" | "dynamic" })}
          options={["fixed", "dynamic"]}
        />
      </Field>
      <p className="-mt-2 text-xs text-ink-muted dark:text-ink-dark-muted">
        {t(
          "agentStudio.builder.tabs.engine.endpointingModeHint",
          "Fixed uses a static delay. Dynamic adapts the delay to how long the caller has been talking."
        )}
      </p>

      {isDynamic ? (
        <>
          <SliderField
            label={t("agentStudio.builder.tabs.engine.endpointingMinMs", "Min Delay")}
            value={agent.endpointingMinMs}
            onChange={(v) => onChange({ endpointingMinMs: v })}
            min={100}
            max={2000}
            step={50}
            unit="ms"
          />
          <SliderField
            label={t("agentStudio.builder.tabs.engine.endpointingMaxMs", "Max Delay")}
            value={agent.endpointingMaxMs}
            onChange={(v) => onChange({ endpointingMaxMs: v })}
            min={500}
            max={6000}
            step={100}
            unit="ms"
          />
          <Toggle
            label={t("agentStudio.builder.tabs.engine.waitForMoreInput", "Wait for More Input")}
            checked={agent.waitForMoreInput}
            onChange={(v) => onChange({ waitForMoreInput: v })}
            description={t(
              "agentStudio.builder.tabs.engine.waitForMoreInputHint",
              "Let the agent keep listening when the caller pauses mid-dictation (e.g. phone numbers, addresses, email)."
            )}
          />
        </>
      ) : (
        <SliderField
          label={t("agentStudio.builder.tabs.engine.endpointingTimeout", "Endpointing Timeout")}
          value={agent.endpointingTimeoutMs}
          onChange={(v) => onChange({ endpointingTimeoutMs: v })}
          min={200}
          max={2000}
          step={50}
          unit="ms"
        />
      )}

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
