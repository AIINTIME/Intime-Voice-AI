"use client";

import { AudioWaveform, Clock, Hourglass, MessageSquare, Scissors, Waves } from "lucide-react";
import {
  Field,
  LabeledSelect,
  NumberField,
  Select,
  SliderField,
  TextAreaField,
  SectionHeading,
  Toggle,
} from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type {
  AgentRecord,
  DeliveryLevel,
  NoiseCancellationType,
  TurnDetectionModel,
} from "@/features/agent-studio/api/agents";

const DELIVERY_LEVEL_OPTIONS: { value: DeliveryLevel; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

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

// Min Duration/Min Words are the two real values the LiveKit engine reads for interruption
// strictness (app/livekit/agent_session.py::build_session reads them straight off the agent row).
// They used to be locked to a value derived from Barge-in Sensitivity — reverted after real-call
// feedback (2026-09-29: "needs to be interrupted multiple times before it works") showed a single
// 0-100 dial wasn't precise enough. The slider below is now just a quick starting point: moving it
// sets both fields to this formula's output, but they stay independently editable afterward — the
// values actually saved (and used on the next call) are whatever ends up in the two fields, not
// the slider position itself.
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

  return (
    // Two columns once the tab is wide (the `cols-2` rule follows the tab's own width), one below that. The six sections keep their original order
    // when stacked: Turn Detection, Interruption Handling and Caller Silence on the left; Noise Cancellation, Delivery Style and Thinking Phrases on the right.
    <div className="cols-2 gap-x-8 gap-y-8">
      <div className="flex min-w-0 flex-col gap-8">
        <section className="flex min-w-0 flex-col gap-5">
          <SectionHeading
            icon={AudioWaveform}
            hint={t(
          "agentStudio.builder.tabs.engine.description",
          "Fine-tune conversation detection, interruption handling, and audio processing settings."
        )}
          >
            {t("agentStudio.builder.tabs.engine.sectionTitle", "Turn Detection")}
          </SectionHeading>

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
            onChange={(v) =>
              onChange({
                bargeInSensitivity: v,
                interruptionMinDurationSec: sensitivityToMinDuration(v),
                interruptionMinWords: sensitivityToMinWords(v),
              })
            }
            min={0}
            max={100}
            unit="%"
          />
          <p className="-mt-2 text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.builder.tabs.engine.bargeInSensitivityHint",
              "Quick starting point for Min Duration/Min Words below — moving this sets both, but you can fine-tune them independently afterward."
            )}
          </p>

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
        </section>

        <section className="flex min-w-0 flex-col gap-5">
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
            <NumberField
              label={t("agentStudio.builder.tabs.engine.interruptionMinDuration", "Min Duration (seconds)")}
              value={agent.interruptionMinDurationSec}
              onChange={(v) => onChange({ interruptionMinDurationSec: v })}
              min={0.1}
              max={2}
              step={0.05}
              hint={t(
                "agentStudio.builder.tabs.engine.interruptionMinDurationHint",
                "How long the caller must speak before it counts as a real interruption. Lower = barges in faster."
              )}
            />
            <NumberField
              label={t("agentStudio.builder.tabs.engine.interruptionMinWords", "Min Words")}
              value={agent.interruptionMinWords}
              onChange={(v) => onChange({ interruptionMinWords: v })}
              min={0}
              max={5}
              step={1}
              hint={t(
                "agentStudio.builder.tabs.engine.interruptionMinWordsHint",
                "How many words the caller must say before it counts as a real interruption. Lower = barges in faster."
              )}
            />
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-5">
          <SectionHeading icon={Clock}>
            {t("agentStudio.builder.tabs.engine.callerSilenceTitle", "Caller Silence")}
          </SectionHeading>

          <NumberField
            label={t("agentStudio.builder.tabs.engine.callerSilenceTimeout", "Silence Timeout (seconds)")}
            value={agent.callerSilenceTimeoutS}
            onChange={(v) => onChange({ callerSilenceTimeoutS: v })}
            min={5}
            max={60}
            step={1}
            hint={t(
              "agentStudio.builder.tabs.engine.callerSilenceTimeoutHint",
              "How long the caller can stay silent before the agent asks \"Are you still there?\". A second consecutive timeout ends the call."
            )}
          />
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        <section className="flex min-w-0 flex-col gap-5">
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
        </section>

        <section className="flex min-w-0 flex-col gap-5">
          <SectionHeading
            icon={MessageSquare}
            hint={t(
          "agentStudio.builder.tabs.engine.deliveryStyleHint",
          "No voice or AI provider has a real \"formality\" or \"verbosity\" setting — these work by adding a fixed coaching instruction to the agent's prompt. Medium leaves the agent's normal behavior unchanged."
        )}
          >
            {t("agentStudio.builder.tabs.engine.deliveryStyleTitle", "Delivery Style")}
          </SectionHeading>

          <Field
            label={t("agentStudio.builder.tabs.engine.formalityLevel", "Formality")}
            hint={t(
              "agentStudio.builder.tabs.engine.formalityLevelHint",
              "How formally the agent addresses the caller."
            )}
          >
            <LabeledSelect value={agent.formalityLevel} onChange={(v) => onChange({ formalityLevel: v })} options={DELIVERY_LEVEL_OPTIONS} />
          </Field>

          <Field
            label={t("agentStudio.builder.tabs.engine.assertivenessLevel", "Assertiveness")}
            hint={t(
              "agentStudio.builder.tabs.engine.assertivenessLevelHint",
              "How firm and direct the agent is versus accommodating."
            )}
          >
            <LabeledSelect
              value={agent.assertivenessLevel}
              onChange={(v) => onChange({ assertivenessLevel: v })}
              options={DELIVERY_LEVEL_OPTIONS}
            />
          </Field>

          <Field
            label={t("agentStudio.builder.tabs.engine.verbosityLevel", "Verbosity")}
            hint={t(
              "agentStudio.builder.tabs.engine.verbosityLevelHint",
              "How brief or elaborate the agent's responses are."
            )}
          >
            <LabeledSelect value={agent.verbosityLevel} onChange={(v) => onChange({ verbosityLevel: v })} options={DELIVERY_LEVEL_OPTIONS} />
          </Field>

          <Toggle
            label={t("agentStudio.builder.tabs.engine.spokenStyleEnable", "Spoken style")}
            checked={agent.spokenStyleEnabled}
            onChange={(v) => onChange({ spokenStyleEnabled: v })}
            description={t(
              "agentStudio.builder.tabs.engine.spokenStyleHint",
              "Short, human phone replies: 1-2 sentences, one idea, at most one question, a quick acknowledgement first. Added after Delivery Style, so Verbosity still wins. Off by default."
            )}
          />

          <Toggle
            label={t("agentStudio.builder.tabs.engine.expressiveEnable", "Expressive voice")}
            checked={agent.expressiveEnabled}
            onChange={(v) => onChange({ expressiveEnabled: v })}
            description={t(
              "agentStudio.builder.tabs.engine.expressiveHint",
              "Lets the voice sound human: soft sighs, a warmer tone, pauses. Works only with Inworld TTS 2, Cartesia, Soniox, ElevenLabs v3 or v4 Turbo, Fish Audio and OpenAI GPT-4o mini TTS; for any other voice this switch does nothing. Off by default."
            )}
          />
          {agent.expressiveEnabled && <ExpressiveStatus agent={agent} onChange={onChange} />}
        </section>

        <section className="flex min-w-0 flex-col gap-5">
          <SectionHeading
            icon={Hourglass}
            hint={t(
          "agentStudio.builder.tabs.engine.thinkingPhrasesHint",
          "When the agent has to look something up in its Knowledge Base and it takes more than about half a second, it says a short phrase like \"Hmm, one second…\" so the caller never hears silence. A fast lookup plays nothing. The wording follows the agent's language, Formality and Verbosity; the answer always waits for the phrase to finish."
        )}
          >
            {t("agentStudio.builder.tabs.engine.thinkingPhrasesTitle", "Thinking Phrases")}
          </SectionHeading>

          <Toggle
            label={t("agentStudio.builder.tabs.engine.thinkingPhrasesEnable", "Enable thinking phrases")}
            checked={agent.thinkingPhrasesEnabled}
            onChange={(v) => onChange({ thinkingPhrasesEnabled: v })}
            description={t(
              "agentStudio.builder.tabs.engine.thinkingPhrasesEnableHint",
              "Off by default. Only applies to agents with a Knowledge Base attached."
            )}
          />

          {agent.thinkingPhrasesEnabled && (
            <TextAreaField
              label={t("agentStudio.builder.tabs.engine.thinkingPhrasesCustom", "Custom phrases (optional)")}
              hint={t(
                "agentStudio.builder.tabs.engine.thinkingPhrasesCustomHint",
                "One per line, in the language the agent speaks. Leave empty to use the built-in phrases. Keep each under about 5 words."
              )}
              value={agent.thinkingPhrasesCustom.join("\n")}
              onChange={(v) => onChange({ thinkingPhrasesCustom: v.split("\n") })}
              rows={3}
              placeholder={"Hmm, ek second…\nJi, ek minute…"}
            />
          )}
        </section>
      </div>
    </div>
  );
}

const TAG_VOICES: Record<string, string> = {
  "inworld-tts-2": "Inworld TTS 2",
  "cartesia-sonic": "Cartesia",
  "soniox-tts": "Soniox",
  "elevenlabs-v3": "ElevenLabs v3",
  "elevenlabs-v4": "ElevenLabs v4 Turbo",
  "fish-audio-s2": "Fish Audio",
};

/** Says, in plain words, what the Expressive voice switch will actually do for the chosen voice. */
function ExpressiveStatus({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const primary = agent.ttsPrimaryVoice;
  const fallback = agent.ttsFallbackVoice;
  const isNote = primary === "openai-gpt-4o-mini-tts";
  const tagVoice = primary ? TAG_VOICES[primary] : undefined;
  let message: string;
  let tone: "ok" | "warn" = "ok";
  if (isNote) {
    message = t(
      "agentStudio.builder.tabs.engine.expressiveNote",
      "OpenAI GPT-4o mini TTS does not use tags. Instead it follows a short plain-English delivery note, set below."
    );
  } else if (!tagVoice) {
    tone = "warn";
    message = t(
      "agentStudio.builder.tabs.engine.expressiveUnsupported",
      "The selected voice does not support expression, so this switch has no effect and nothing extra is spoken. Choose Inworld TTS 2, Cartesia, Soniox, ElevenLabs v3 or v4 Turbo, Fish Audio or OpenAI GPT-4o mini TTS on the Voice & Models tab."
    );
  } else if (fallback && fallback !== primary) {
    tone = "warn";
    message = t(
      "agentStudio.builder.tabs.engine.expressiveFallback",
      "A different fallback voice is set, and it would read the expression tags aloud if it ever took over. Expression is therefore switched off until the fallback voice is removed or matches."
    );
  } else {
    message = `${tagVoice}: ` + t("agentStudio.builder.tabs.engine.expressiveActive", "expression tags are active. The tags are never spoken aloud and never appear in the transcript.");
  }
  return (
    <div className="flex flex-col gap-3">
      <p
        className={
          tone === "ok"
            ? "rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200"
            : "rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
        }
      >
        {message}
      </p>
      {isNote && (
        <TextAreaField
          label={t("agentStudio.builder.tabs.engine.expressiveNoteLabel", "Delivery note (optional)")}
          hint={t(
            "agentStudio.builder.tabs.engine.expressiveNoteHint",
            "A plain-English instruction for how the voice should speak, e.g. \"warm, slow and reassuring\". Leave empty to use the built-in warm phone-counsellor note."
          )}
          value={agent.ttsStyleNote ?? ""}
          onChange={(v) => onChange({ ttsStyleNote: v || null })}
          rows={3}
          placeholder="Speak warmly and naturally, like a helpful phone counsellor…"
        />
      )}
    </div>
  );
}
