"use client";

import { Languages, Lock, Mic, Settings2, Shield } from "lucide-react";
import {
  Collapsible,
  Field,
  LabeledSelect,
  ModelNote,
  ModelPickerCard,
  ProviderModelSelect,
  SettingRow,
  SwitchControl,
  SectionHeading,
  Select,
  TabPanel,
  ModelPair,
} from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { PROVIDER_NOTES, STT_LANGUAGE_OPTIONS } from "./provider-notes";
import { useAllocatedCatalog } from "./use-allocated-catalog";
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

// The "Mode" dropdown maps directly to Sarvam's own real STT API parameter
// (SarvamSTTModes — confirmed against the installed livekit-plugins-sarvam package); no other
// STT vendor has an equivalent capability, so the control is disabled rather than silently
// no-op'd when a different fallback provider is selected.
const SARVAM_FALLBACK_PROVIDER_ID = "sarvam-saaras-v3";

export function SttTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const { catalog, flat, loaded } = useAllocatedCatalog("stt");
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(flat);

  const primaryNote = agent.sttPrimary ? PROVIDER_NOTES[agent.sttPrimary] : undefined;
  const fallbackNote = agent.sttFallback ? PROVIDER_NOTES[agent.sttFallback] : undefined;
  const isSarvamFallback = agent.sttFallback === SARVAM_FALLBACK_PROVIDER_ID;

  return (
    <TabPanel wide>
      <SectionHeading
        icon={Mic}
        hint={t(
          "agentStudio.builder.tabs.stt.description",
          "Configure the primary and fallback speech-to-text models for transcription."
        )}
      >
        {t("agentStudio.builder.tabs.stt.sectionTitle", "Speech-to-Text (STT)")}
      </SectionHeading>

      <ModelPair
        primary={
          <>
            <ModelPickerCard icon={Mic} title={t("agentStudio.builder.tabs.stt.primaryProvider", "Primary STT")} description={t("agentStudio.builder.tabs.stt.primaryProviderHint", "Model for converting speech to text.")}>
              <ProviderModelSelect
                value={agent.sttPrimary}
                onChange={(v) => onChange(v === agent.sttFallback ? { sttPrimary: v, sttFallback: null } : { sttPrimary: v })}
                catalog={catalog}
                loaded={loaded}
                ariaLabel="Primary STT model"
              />
            </ModelPickerCard>

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.primaryTag", "Primary")}
              rows
            >
              {primaryNote && <ModelNote title={primaryNote.title}>{primaryNote.body}</ModelNote>}

              <SettingRow icon={Languages} label={t("agentStudio.builder.tabs.stt.language", "Language")}>
                <div className="w-[220px] max-w-full [&>select]:w-full">
                <Select
                  value={agent.sttLanguage ?? LANGUAGE_OPTIONS[0]}
                  onChange={(v) => onChange({ sttLanguage: v })}
                  options={LANGUAGE_OPTIONS}
                />
                </div>
              </SettingRow>

              <SettingRow
                icon={Lock}
                label={t("agentStudio.builder.tabs.stt.strictLanguageHints", "Strict language")}
                hint={t(
                  "agentStudio.builder.tabs.stt.strictLanguageHintsHint",
                  "When enabled, recognition is locked to the Language selected above — auto-detection of other languages is disabled. Useful when you are certain of the caller's language and want to prevent false detections."
                )}
              >
                <SwitchControl checked={agent.sttStrictLanguageHints} onChange={(v) => onChange({ sttStrictLanguageHints: v })} label={t("agentStudio.builder.tabs.stt.strictLanguageHints", "Strict language")} />
              </SettingRow>
            </Collapsible>
          </>
        }
        fallback={
          <>
            <ModelPickerCard icon={Shield} title={t("agentStudio.builder.tabs.stt.fallbackProvider", "Fallback STT")} description={t("agentStudio.builder.tabs.stt.fallbackProviderHint", "Optional fallback if the primary model fails.")}>
              <ProviderModelSelect
                value={agent.sttFallback}
                onChange={guard(agent.sttPrimary, "fallback", (v) => onChange({ sttFallback: v }))}
                catalog={catalog}
                loaded={loaded}
                excludeId={agent.sttPrimary}
                ariaLabel="Fallback STT model"
              />
              {duplicated(agent.sttPrimary, agent.sttFallback) && (
                <DuplicateFallbackWarning
                  message={t(
                    "agentStudio.builder.tabs.stt.duplicateInline",
                    "The fallback is the same as the primary provider. Pick a different one."
                  )}
                />
              )}
            </ModelPickerCard>

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.fallbackTag", "Fallback")}
              rows
            >
              {fallbackNote && <ModelNote title={fallbackNote.title}>{fallbackNote.body}</ModelNote>}

              <SettingRow
                icon={Languages}
                label={t("agentStudio.builder.tabs.stt.fallbackLanguage", "Language")}
                hint={t(
                  "agentStudio.builder.tabs.stt.fallbackLanguageHint",
                  "BCP-47 language code of the expected input speech. Use 'unknown' for automatic language detection, or specify a language code for best accuracy when the caller's language is known."
                )}
              >
                <div className="w-[220px] max-w-full [&>select]:w-full">
                <LabeledSelect
                  value={agent.sttFallbackLanguage}
                  onChange={(v) => onChange({ sttFallbackLanguage: v })}
                  options={FALLBACK_LANGUAGES}
                />
                </div>
              </SettingRow>

              <SettingRow
                icon={Settings2}
                label={t("agentStudio.builder.tabs.stt.fallbackMode", "Mode")}
                hint={
                  isSarvamFallback
                    ? t(
                        "agentStudio.builder.tabs.stt.fallbackModeHint",
                        "Output mode for recognition results: 'transcribe' for standard transcription, 'translate' for English translation, 'verbatim' for word-for-word output, 'translit' for transliteration, 'codemix' for code-mixed output."
                      )
                    : t(
                        "agentStudio.builder.tabs.stt.fallbackModeUnsupportedHint",
                        "Only available for the Sarvam fallback provider — the provider you've selected above doesn't support this."
                      )
                }
              >
                <div className="w-[220px] max-w-full [&>select]:w-full">
                <LabeledSelect
                  value={agent.sttFallbackMode}
                  onChange={(v) => onChange({ sttFallbackMode: v })}
                  options={STT_MODES}
                  disabled={!isSarvamFallback}
                />
                </div>
              </SettingRow>
            </Collapsible>
          </>
        }
      />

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
