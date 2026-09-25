"use client";

import { AudioWaveform, Scissors, Waves } from "lucide-react";
import {
  Field,
  LabeledSelect,
  NumberField,
  Select,
  SliderField,
  TabPanel,
  SectionHeading,
  SectionHint,
  Toggle,
} from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, NoiseCancellationType, TurnDetectionModel } from "@/features/agent-studio/api/agents";

const TURN_DETECTION_OPTIONS: { value: TurnDetectionModel; label: string }[] = [
  { value: "none", label: "No turn detection" },
  { value: "english_vad", label: "English & VAD" },
  { value: "multilingual_vad", label: "Multilingual & VAD" },
  { value: "vad_only", label: "VAD Only" },
  { value: "stt_only", label: "STT Only" },
];

const NOISE_CANCELLATION_OPTIONS: { value: NoiseCancellationType; label: string }[] = [
  { value: "none", label: "None" },
  { value: "ai_coustics_voice_focus", label: "AI Coustics Voice Focus" },
  { value: "rnnoise", label: "RNNoise" },
];

// The reference UI expresses endpointing delays in seconds while the column stores
// milliseconds, so conversion happens at the input boundary only.
const msToSec = (ms: number) => Math.round((ms / 1000) * 100) / 100;
const secToMs = (sec: number) => Math.round(sec * 1000);

// Barge-in Sensitivity is the one dial the LiveKit engine actually reads for interruption
// strictness — Min Duration/Min Words below are derived from it (not independently settable),
// since the real API only exposes those two more granular numbers, not a single 0-100 scale.
// Mirrors app/livekit/agent_session.py::_resolve_interruption_from_sensitivity exactly.
function sensitivityToMinDuration(sensitivity: number): number {
  const frac = Math.max(0, Math.min(100, sensitivity)) / 100;
  return Math.round((1.5 - frac * 1.3) * 100) / 100;
}
function sensitivityToMinWords(sensitivity: number): number {
  const frac = Math.max(0, Math.min(100, sensitivity)) / 100;
  return Math.round(3 - frac * 3);
}

export function EngineTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const isDynamic = agent.endpointingMode === "dynamic";
  const derivedMinDuration = sensitivityToMinDuration(agent.bargeInSensitivity);
  const derivedMinWords = sensitivityToMinWords(agent.bargeInSensitivity);

  return (
    <TabPanel>
      <SectionHeading icon={AudioWaveform}>
        {t("agentStudio.builder.tabs.engine.sectionTitle", "Turn Detection")}
      </SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.engine.description",
          "Fine-tune conversation detection, interruption handling, and audio processing settings."
        )}
      </SectionHint>

      <Field
        label={t("agentStudio.builder.tabs.engine.turnDetectionModel", "Model")}
        hint={t(
          "agentStudio.builder.tabs.engine.turnDetectionModelHint",
          "How the agent decides when it's the agent's turn to speak."
        )}
      >
        <LabeledSelect
          value={agent.turnDetectionModel}
          onChange={(v) => onChange({ turnDetectionModel: v })}
          options={TURN_DETECTION_OPTIONS}
        />
      </Field>

      <SliderField
        label={t("agentStudio.builder.tabs.engine.bargeInSensitivity", "Barge-in Sensitivity")}
        value={agent.bargeInSensitivity}
        onChange={(v) => onChange({ bargeInSensitivity: v })}
        min={0}
        max={100}
        unit="%"
      />

      <Field
        label={t("agentStudio.builder.tabs.engine.endpointingMode", "Endpointing Mode")}
        hint={t(
          "agentStudio.builder.tabs.engine.endpointingModeHint",
          "Fixed uses static min/max delay. Dynamic adapts delay to conversation rhythm."
        )}
      >
        <Select
          value={agent.endpointingMode}
          onChange={(v) => onChange({ endpointingMode: v as "fixed" | "dynamic" })}
          options={["fixed", "dynamic"]}
        />
      </Field>

      {isDynamic ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label={t("agentStudio.builder.tabs.engine.endpointingMinSec", "Min Delay (seconds)")}
              value={msToSec(agent.endpointingMinMs)}
              onChange={(v) => onChange({ endpointingMinMs: secToMs(v) })}
              min={0.1}
              max={2}
              step={0.1}
              hint={t(
                "agentStudio.builder.tabs.engine.endpointingMinSecHint",
                "Minimum delay before considering the user finished speaking."
              )}
            />
            <NumberField
              label={t("agentStudio.builder.tabs.engine.endpointingMaxSec", "Max Delay (seconds)")}
              value={msToSec(agent.endpointingMaxMs)}
              onChange={(v) => onChange({ endpointingMaxMs: secToMs(v) })}
              min={0.5}
              max={6}
              step={0.1}
              hint={t(
                "agentStudio.builder.tabs.engine.endpointingMaxSecHint",
                "Maximum delay before forcing endpointing."
              )}
            />
          </div>
          <Toggle
            label={t("agentStudio.builder.tabs.engine.waitForMoreInput", "Wait for More Input")}
            checked={agent.waitForMoreInput}
            onChange={(v) => onChange({ waitForMoreInput: v })}
            description={t(
              "agentStudio.builder.tabs.engine.waitForMoreInputHint",
              "Let the agent stay silent and keep listening when the user pauses mid-dictation (e.g. phone numbers, addresses, email)."
            )}
          />
        </>
      ) : (
        <NumberField
          label={t("agentStudio.builder.tabs.engine.endpointingTimeoutSec", "Endpointing Delay (seconds)")}
          value={msToSec(agent.endpointingTimeoutMs)}
          onChange={(v) => onChange({ endpointingTimeoutMs: secToMs(v) })}
          min={0.2}
          max={2}
          step={0.1}
          hint={t(
            "agentStudio.builder.tabs.engine.endpointingTimeoutSecHint",
            "Silence required before the agent treats the caller's turn as finished."
          )}
        />
      )}

      <SectionHeading icon={Scissors}>
        {t("agentStudio.builder.tabs.engine.interruptionTitle", "Interruption Handling")}
      </SectionHeading>

      <Toggle
        label={t("agentStudio.builder.tabs.engine.adaptiveInterruption", "Adaptive Interruption")}
        checked={agent.adaptiveInterruption}
        onChange={(v) => onChange({ adaptiveInterruption: v })}
        description={t(
          "agentStudio.builder.tabs.engine.adaptiveInterruptionHint",
          "Use ML-based interruption detection instead of VAD."
        )}
      />

      <div className="grid grid-cols-2 gap-3">
        <div className="pointer-events-none opacity-70">
          <NumberField
            label={t("agentStudio.builder.tabs.engine.interruptionMinDuration", "Min Duration (seconds)")}
            value={derivedMinDuration}
            onChange={() => {}}
            hint={t(
              "agentStudio.builder.tabs.engine.interruptionMinDurationHint",
              "Auto-computed from Barge-in Sensitivity above — not independently editable."
            )}
          />
        </div>
        <div className="pointer-events-none opacity-70">
          <NumberField
            label={t("agentStudio.builder.tabs.engine.interruptionMinWords", "Min Words")}
            value={derivedMinWords}
            onChange={() => {}}
            hint={t(
              "agentStudio.builder.tabs.engine.interruptionMinWordsHint",
              "Auto-computed from Barge-in Sensitivity above — not independently editable."
            )}
          />
        </div>
      </div>

      <SectionHeading icon={Waves}>
        {t("agentStudio.builder.tabs.engine.noiseCancellationTitle", "Noise Cancellation")}
      </SectionHeading>

      <Field
        label={t("agentStudio.builder.tabs.engine.noiseCancellationType", "Type")}
        hint={t(
          "agentStudio.builder.tabs.engine.noiseCancellationTypeHint",
          "Type of background noise cancellation to apply."
        )}
      >
        <LabeledSelect
          value={agent.noiseCancellationType}
          onChange={(v) => onChange({ noiseCancellationType: v })}
          options={NOISE_CANCELLATION_OPTIONS}
        />
      </Field>

      {agent.noiseCancellationType !== "none" && (
        <SliderField
          label={t("agentStudio.builder.tabs.engine.noiseCancellationLevel", "Enhancement Level")}
          value={agent.noiseCancellationLevel}
          onChange={(v) => onChange({ noiseCancellationLevel: v })}
          min={0}
          max={100}
          unit="%"
        />
      )}
    </TabPanel>
  );
}
