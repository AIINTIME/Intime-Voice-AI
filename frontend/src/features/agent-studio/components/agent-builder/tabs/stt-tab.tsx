"use client";

import { useEffect, useState } from "react";
import { Mic } from "lucide-react";
import {
  Collapsible,
  Field,
  LabeledSelect,
  ModelNote,
  MultiSelect,
  ProviderSelect,
  SectionHeading,
  SectionHint,
  Select,
  TabPanel,
  TextAreaField,
  Toggle,
} from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { PROVIDER_NOTES, STT_LANGUAGE_OPTIONS } from "./provider-notes";
import { getProviderCatalog, type ProviderInfo } from "@/features/agent-studio/api/providers";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, SttMode } from "@/features/agent-studio/api/agents";

const LANGUAGE_OPTIONS = ["English (India)", "Hindi", "English (US)", "Hinglish (code-switched)"];

const STT_MODES: { value: SttMode; label: string }[] = [
  { value: "transcribe", label: "transcribe" },
  { value: "translate", label: "translate" },
  { value: "verbatim", label: "verbatim" },
  { value: "translit", label: "translit" },
  { value: "codemix", label: "codemix" },
];

const FALLBACK_LANGUAGES = [
  { value: "unknown", label: "unknown (auto-detect)" },
  ...STT_LANGUAGE_OPTIONS,
];

export function SttTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(providers);

  useEffect(() => {
    getProviderCatalog()
      .then((catalog) => setProviders(catalog.stt))
      .catch(() => setProviders([]));
  }, []);

  const primaryNote = agent.sttPrimary ? PROVIDER_NOTES[agent.sttPrimary] : undefined;
  const fallbackNote = agent.sttFallback ? PROVIDER_NOTES[agent.sttFallback] : undefined;

  const sttOptions =
    agent.realtimeEngine === "livekit"
      ? providers.map((p) => ({
          ...p,
          disabled: p.livekitCompatible === false,
          disabledReason: "no LiveKit plugin",
        }))
      : providers;

  return (
    <TabPanel>
      <SectionHeading icon={Mic}>{t("agentStudio.builder.tabs.stt.sectionTitle", "Speech-to-Text (STT)")}</SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.stt.description",
          "Configure the primary and fallback speech-to-text models for transcription."
        )}
      </SectionHint>

      <Field
        label={t("agentStudio.builder.tabs.stt.primaryProvider", "Primary STT")}
        hint={t("agentStudio.builder.tabs.stt.primaryProviderHint", "Model for converting speech to text.")}
      >
        <ProviderSelect
          value={agent.sttPrimary}
          onChange={guard(agent.sttFallback, "primary", (v) => onChange({ sttPrimary: v }))}
          options={sttOptions}
        />
      </Field>

      <Collapsible label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}>
        {primaryNote && <ModelNote title={primaryNote.title}>{primaryNote.body}</ModelNote>}

        <Field label={t("agentStudio.builder.tabs.stt.language", "Language")}>
          <Select
            value={agent.sttLanguage ?? LANGUAGE_OPTIONS[0]}
            onChange={(v) => onChange({ sttLanguage: v })}
            options={LANGUAGE_OPTIONS}
          />
        </Field>

        <MultiSelect
          label={t("agentStudio.builder.tabs.stt.languageHints", "Language hints")}
          selected={agent.sttLanguageHints}
          onChange={(v) => onChange({ sttLanguageHints: v })}
          options={STT_LANGUAGE_OPTIONS}
          hint={t(
            "agentStudio.builder.tabs.stt.languageHintsHint",
            "Bias recognition toward the languages you expect on this line."
          )}
        />

        <Toggle
          label={t("agentStudio.builder.tabs.stt.strictLanguageHints", "Strict language hints")}
          checked={agent.sttStrictLanguageHints}
          onChange={(v) => onChange({ sttStrictLanguageHints: v })}
          description={t(
            "agentStudio.builder.tabs.stt.strictLanguageHintsHint",
            "When enabled, restricts recognition to only the languages listed in language hints. Useful when you are certain of the caller's language and want to prevent false detections."
          )}
        />
      </Collapsible>

      <Field
        label={t("agentStudio.builder.tabs.stt.fallbackProvider", "Fallback STT")}
        hint={t("agentStudio.builder.tabs.stt.fallbackProviderHint", "Optional fallback if the primary model fails.")}
      >
        <ProviderSelect
          value={agent.sttFallback}
          onChange={guard(agent.sttPrimary, "fallback", (v) => onChange({ sttFallback: v }))}
          options={sttOptions}
        />
        {duplicated(agent.sttPrimary, agent.sttFallback) && (
          <DuplicateFallbackWarning
            message={t(
              "agentStudio.builder.tabs.stt.duplicateInline",
              "The fallback is the same as the primary provider. Pick a different one."
            )}
          />
        )}
      </Field>

      <Collapsible label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}>
        {fallbackNote && <ModelNote title={fallbackNote.title}>{fallbackNote.body}</ModelNote>}

        <Field
          label={t("agentStudio.builder.tabs.stt.fallbackLanguage", "Language")}
          hint={t(
            "agentStudio.builder.tabs.stt.fallbackLanguageHint",
            "BCP-47 language code of the expected input speech. Use 'unknown' for automatic language detection, or specify a language code for best accuracy when the caller's language is known."
          )}
        >
          <LabeledSelect
            value={agent.sttFallbackLanguage}
            onChange={(v) => onChange({ sttFallbackLanguage: v })}
            options={FALLBACK_LANGUAGES}
          />
        </Field>

        <Field
          label={t("agentStudio.builder.tabs.stt.fallbackMode", "Mode")}
          hint={t(
            "agentStudio.builder.tabs.stt.fallbackModeHint",
            "Output mode for recognition results: 'transcribe' for standard transcription, 'translate' for English translation, 'verbatim' for word-for-word output, 'translit' for transliteration, 'codemix' for code-mixed output."
          )}
        >
          <LabeledSelect
            value={agent.sttFallbackMode}
            onChange={(v) => onChange({ sttFallbackMode: v })}
            options={STT_MODES}
          />
        </Field>

        <TextAreaField
          label={t("agentStudio.builder.tabs.stt.fallbackPrompt", "Prompt")}
          value={agent.sttFallbackPrompt ?? ""}
          onChange={(v) => onChange({ sttFallbackPrompt: v })}
          rows={3}
          hint={t(
            "agentStudio.builder.tabs.stt.fallbackPromptHint",
            "Optional context hint to improve transcription accuracy. Useful for domain-specific vocabulary or expected topics."
          )}
        />
      </Collapsible>

      <FallbackConflictDialog
        conflict={conflict}
        onClose={dismiss}
        label={conflict ? labelFor(conflict.id) : ""}
        title={t("agentStudio.builder.tabs.stt.duplicateTitle", "Pick a different provider")}
        body={
          conflict?.slot === "fallback"
            ? t(
                "agentStudio.builder.tabs.stt.duplicateFallbackBody",
                "is already set as the primary provider. A fallback only helps if it's a different provider — otherwise a failing transcription would just retry the same one. Please select a different fallback provider."
              )
            : t(
                "agentStudio.builder.tabs.stt.duplicatePrimaryBody",
                "is already set as the fallback provider. Please choose a different primary provider, or change the fallback first."
              )
        }
      />
    </TabPanel>
  );
}
