"use client";

import { useEffect, useState } from "react";
import { Volume2, Play, Loader2, Shield, Gauge, Thermometer, Languages, Smile } from "lucide-react";
import {
  Collapsible,
  Field,
  LabeledSelect,
  ModelNote,
  MultiSelect,
  NumberField,
  ModelPickerCard,
  ProviderModelSelect,
  SettingRow,
  SectionHeading,
  TabPanel,
  ModelPair,
  VoiceSelect,
} from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { PROVIDER_NOTES, STT_LANGUAGE_OPTIONS, TTS_EMOTION_OPTIONS } from "./provider-notes";
import { getTtsVoices, type VoiceInfo } from "@/features/agent-studio/api/providers";
import { useAllocatedCatalog } from "./use-allocated-catalog";
import { synthesizeSpeech } from "@/features/agent-studio/api/tts";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";

const SAMPLE_TEXT = "Hi, this is your voice agent. This is a sample of how I sound.";

// Which TTS providers' underlying voice engine actually exposes these controls — confirmed by
// inspecting the real installed livekit-plugins-* packages (see backend's provider_mapping.py).
// Every other provider's plugin simply has no matching parameter at all, so the dial would be
// visible but silently do nothing — blurred + explained here instead of leaving that a surprise.
const TTS_TEMPERATURE_PROVIDERS = new Set(["inworld-tts-1", "sarvam-bulbul"]);
const TTS_EMOTION_PROVIDERS = new Set(["cartesia-sonic"]);
// Every provider wired in backend's provider_mapping.py has a real speed/rate kwarg except these
// two — elevenlabs.TTS and deepgram.TTS have no speaking-rate parameter at all (confirmed via
// inspect.signature against the real installed SDKs).
const TTS_SPEED_UNSUPPORTED_PROVIDERS = new Set(["elevenlabs", "deepgram-aura"]);

export function TtsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [primaryVoices, setPrimaryVoices] = useState<VoiceInfo[]>([]);
  const [fallbackVoices, setFallbackVoices] = useState<VoiceInfo[]>([]);
  const { catalog, flat, loaded } = useAllocatedCatalog("tts");
  const providerNameOf = (modelId: string | null) => (modelId ? catalog.find((p) => p.models.some((m) => m.id === modelId))?.name : undefined);
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(flat);

  // Each vendor's voice catalog (ElevenLabs voice_ids, Cartesia voice UUIDs, etc.) is fetched
  // fresh whenever the selected provider changes — an empty result means that provider has no
  // selectable voices, so the picker stays hidden and synthesis just uses its one built-in voice.
  useEffect(() => {
    if (!agent.ttsPrimaryVoice) {
      setPrimaryVoices([]);
      return;
    }
    getTtsVoices(agent.ttsPrimaryVoice)
      .then((res) => setPrimaryVoices(res.voices))
      .catch(() => setPrimaryVoices([]));
  }, [agent.ttsPrimaryVoice]);

  useEffect(() => {
    if (!agent.ttsFallbackVoice) {
      setFallbackVoices([]);
      return;
    }
    getTtsVoices(agent.ttsFallbackVoice)
      .then((res) => setFallbackVoices(res.voices))
      .catch(() => setFallbackVoices([]));
  }, [agent.ttsFallbackVoice]);

  async function play(providerId: string, voiceId?: string | null) {
    setError(null);
    setPlayingId(providerId);
    try {
      const blob = await synthesizeSpeech(providerId, SAMPLE_TEXT, voiceId ?? undefined);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => setPlayingId(null);
      await audio.play();
    } catch {
      setError(t("agentStudio.builder.tabs.tts.playError", "Couldn't generate sample audio for this provider."));
      setPlayingId(null);
    }
  }

  // `playingId` is null while nothing plays, and an unset voice is null too: compare only when a voice is actually chosen, or the
  // spinner shows forever for an empty fallback (null === null).
  const primaryPlaying = !!agent.ttsPrimaryVoice && playingId === agent.ttsPrimaryVoice;
  const fallbackPlaying = !!agent.ttsFallbackVoice && playingId === agent.ttsFallbackVoice;

  const primaryNote = agent.ttsPrimaryVoice ? PROVIDER_NOTES[agent.ttsPrimaryVoice] : undefined;
  const fallbackNote = agent.ttsFallbackVoice ? PROVIDER_NOTES[agent.ttsFallbackVoice] : undefined;

  // No provider picked yet -> nothing to compare against, so don't blur pre-emptively.
  const temperatureSupported = !agent.ttsPrimaryVoice || TTS_TEMPERATURE_PROVIDERS.has(agent.ttsPrimaryVoice);
  const emotionsSupported = !agent.ttsFallbackVoice || TTS_EMOTION_PROVIDERS.has(agent.ttsFallbackVoice);
  const speedSupported = !agent.ttsPrimaryVoice || !TTS_SPEED_UNSUPPORTED_PROVIDERS.has(agent.ttsPrimaryVoice);
  const speedDisabledReason = t(
    "agentStudio.builder.tabs.tts.speedUnsupported",
    "The selected voice provider doesn't expose a speed control — this setting won't have any effect for this voice."
  );
  const temperatureDisabledReason = t(
    "agentStudio.builder.tabs.tts.temperatureUnsupported",
    "The selected voice provider doesn't expose a temperature control — this won't have any effect until you pick Inworld or Sarvam."
  );
  const emotionsDisabledReason = t(
    "agentStudio.builder.tabs.tts.emotionsUnsupported",
    "The selected fallback voice provider doesn't expose emotion controls — this won't have any effect until you pick Cartesia."
  );

  return (
    <TabPanel wide>
      <SectionHeading
        icon={Volume2}
        hint={t(
          "agentStudio.builder.tabs.tts.description",
          "Configure the primary and fallback voice models for text-to-speech."
        )}
        action={
          <button
            type="button"
            onClick={() => setComparing((c) => !c)}
            className="rounded-lg bg-accent-violet-50 px-2.5 py-1 text-[11px] font-medium text-accent-violet-700 hover:brightness-95"
          >
            {comparing
              ? t("agentStudio.builder.tabs.tts.hideCompare", "Hide comparison")
              : t("agentStudio.builder.tabs.tts.compareVoices", "Compare Voices")}
          </button>
        }
      >
        {t("agentStudio.builder.tabs.tts.sectionTitle", "Voice Model")}
      </SectionHeading>

      {/* The old always-visible "Sample Playback" list, now behind Compare Voices so the tab
          isn't dominated by it. */}
      {comparing && (
        <div className="flex flex-col gap-2">
          {flat.map((p) => (
            <div key={p.id} className="flex items-center justify-between px-4 py-2.5 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)]">
              <span className="text-sm text-ink">{p.label}</span>
              <button
                onClick={() => play(p.id)}
                disabled={!p.configured || playingId === p.id}
                className="flex items-center gap-1.5 rounded-lg bg-accent-violet-50 px-3 py-1.5 text-xs font-medium text-accent-violet-700 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {playingId === p.id ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                {playingId === p.id
                  ? t("agentStudio.builder.tabs.tts.playing", "Playing…")
                  : p.configured
                    ? t("agentStudio.builder.tabs.tts.playSample", "Play sample")
                    : t("agentStudio.builder.tabs.tts.notConfigured", "Not configured")}
              </button>
            </div>
          ))}
          {error && <p className="text-xs text-status-danger-text">{error}</p>}
        </div>
      )}

      <ModelPair
        primary={
          <>
            <ModelPickerCard icon={Volume2} title={t("agentStudio.builder.tabs.tts.primaryVoice", "Primary Voice Model")} description={t("agentStudio.builder.tabs.tts.primaryVoiceHint", "Voice model for text-to-speech conversion.")}>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <ProviderModelSelect
                    value={agent.ttsPrimaryVoice}
                    onChange={(v) =>
                      onChange(
                        v === agent.ttsFallbackVoice
                          ? { ttsPrimaryVoice: v, ttsPrimaryVoiceId: null, ttsFallbackVoice: null, ttsFallbackVoiceId: null }
                          : { ttsPrimaryVoice: v, ttsPrimaryVoiceId: null }
                      )
                    }
                    catalog={catalog}
                    loaded={loaded}
                    ariaLabel="Primary voice model"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => agent.ttsPrimaryVoice && play(agent.ttsPrimaryVoice, agent.ttsPrimaryVoiceId)}
                  disabled={!agent.ttsPrimaryVoice || primaryPlaying}
                  aria-label={t("agentStudio.builder.tabs.tts.playSample", "Play sample")}
                  className="mb-3.5 flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-accent-violet-500/30 bg-accent-violet-50 text-accent-violet-700 transition-[transform,filter,background-color] hover:brightness-95 active:scale-95 disabled:opacity-40"
                  title={t("agentStudio.builder.tabs.tts.playSample", "Play sample")}
                >
                  {primaryPlaying ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} className="translate-x-px" />}
                </button>
              </div>
              {primaryVoices.length > 0 && (
                <div className="mt-2">
                  <VoiceSelect
                    value={agent.ttsPrimaryVoiceId}
                    onChange={(v) => onChange({ ttsPrimaryVoiceId: v })}
                    options={primaryVoices}
                    providerName={providerNameOf(agent.ttsPrimaryVoice)}
                  />
                </div>
              )}
            </ModelPickerCard>

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.primaryTag", "Primary")}
              rows
            >
              {primaryNote && <ModelNote title={primaryNote.title}>{primaryNote.body}</ModelNote>}

              <div
                className={speedSupported ? undefined : "pointer-events-none opacity-40"}
                title={speedSupported ? undefined : speedDisabledReason}
              >
                <NumberField
                  icon={Gauge}
                  label={t("agentStudio.builder.tabs.tts.speakingRate", "Speaking rate")}
                  value={agent.ttsSpeakingRate}
                  onChange={(v) => onChange({ ttsSpeakingRate: v })}
                  min={0.5}
                  max={2}
                  step={0.1}
                  hint={
                    speedSupported
                      ? t("agentStudio.builder.tabs.tts.speakingRateHint", "Speech rate multiplier (0.5–2.0).")
                      : speedDisabledReason
                  }
                />
              </div>
              <div
                className={temperatureSupported ? undefined : "pointer-events-none opacity-40"}
                title={temperatureSupported ? undefined : temperatureDisabledReason}
              >
                <NumberField
                  icon={Thermometer}
                  label={t("agentStudio.builder.tabs.tts.temperature", "Temperature")}
                  value={agent.ttsTemperature}
                  onChange={(v) => onChange({ ttsTemperature: v })}
                  min={0}
                  max={2}
                  step={0.1}
                  hint={
                    temperatureSupported
                      ? t(
                          "agentStudio.builder.tabs.tts.temperatureHint",
                          "Controls voice randomness (0–2). Higher values sound more natural but less predictable."
                        )
                      : temperatureDisabledReason
                  }
                />
              </div>
            </Collapsible>
          </>
        }
        fallback={
          <>
            <ModelPickerCard icon={Shield} title={t("agentStudio.builder.tabs.tts.fallbackVoice", "Fallback Voice Model")} description={t("agentStudio.builder.tabs.tts.fallbackVoiceHint", "Optional fallback voice model if the primary model fails.")}>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <ProviderModelSelect
                    value={agent.ttsFallbackVoice}
                    onChange={guard(agent.ttsPrimaryVoice, "fallback", (v) =>
                      onChange({ ttsFallbackVoice: v, ttsFallbackVoiceId: null })
                    )}
                    catalog={catalog}
                    loaded={loaded}
                    excludeId={agent.ttsPrimaryVoice}
                    ariaLabel="Fallback voice model"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => agent.ttsFallbackVoice && play(agent.ttsFallbackVoice, agent.ttsFallbackVoiceId)}
                  disabled={!agent.ttsFallbackVoice || fallbackPlaying}
                  aria-label={t("agentStudio.builder.tabs.tts.playSample", "Play sample")}
                  className="mb-3.5 flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-accent-violet-500/30 bg-accent-violet-50 text-accent-violet-700 transition-[transform,filter,background-color] hover:brightness-95 active:scale-95 disabled:opacity-40"
                  title={t("agentStudio.builder.tabs.tts.playSample", "Play sample")}
                >
                  {fallbackPlaying ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} className="translate-x-px" />}
                </button>
              </div>
              {fallbackVoices.length > 0 && (
                <div className="mt-2">
                  <VoiceSelect
                    value={agent.ttsFallbackVoiceId}
                    onChange={(v) => onChange({ ttsFallbackVoiceId: v })}
                    options={fallbackVoices}
                    providerName={providerNameOf(agent.ttsFallbackVoice)}
                  />
                </div>
              )}
              {duplicated(agent.ttsPrimaryVoice, agent.ttsFallbackVoice) && (
                <DuplicateFallbackWarning
                  message={t(
                    "agentStudio.builder.tabs.tts.duplicateInline",
                    "The fallback is the same as the primary voice. Pick a different one."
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
                label={t("agentStudio.builder.tabs.tts.fallbackLanguage", "Language")}
                hint={t("agentStudio.builder.tabs.tts.fallbackLanguageHint", "Language code for speech synthesis.")}
              >
                <div className="w-[220px] max-w-full [&>select]:w-full">
                <LabeledSelect
                  value={agent.ttsFallbackLanguage ?? ""}
                  onChange={(v) => onChange({ ttsFallbackLanguage: v })}
                  options={STT_LANGUAGE_OPTIONS}
                  placeholder={t("agentStudio.builder.tabs.tts.selectLanguage", "Select…")}
                />
                </div>
              </SettingRow>

              <div
                className={emotionsSupported ? undefined : "pointer-events-none opacity-40"}
                title={emotionsSupported ? undefined : emotionsDisabledReason}
              >
                <MultiSelect
                  icon={Smile}
                  label={t("agentStudio.builder.tabs.tts.emotions", "Emotions")}
                  selected={agent.ttsEmotions}
                  onChange={(v) => onChange({ ttsEmotions: v })}
                  options={TTS_EMOTION_OPTIONS}
                  hint={
                    emotionsSupported
                      ? t("agentStudio.builder.tabs.tts.emotionsHint", "Delivery styles to steer the voice toward.")
                      : emotionsDisabledReason
                  }
                />
              </div>
            </Collapsible>
          </>
        }
      />

      <FallbackConflictDialog
        conflict={conflict}
        onClose={dismiss}
        label={conflict ? labelFor(conflict.id) : ""}
        title={t("agentStudio.builder.tabs.tts.duplicateTitle", "Pick a different voice")}
        body={
          conflict?.slot === "fallback"
            ? t(
                "agentStudio.builder.tabs.tts.duplicateFallbackBody",
                "is already set as the primary voice. A fallback only helps if it's a different voice provider — otherwise a failing synthesis would just retry the same one. Please select a different fallback voice."
              )
            : t(
                "agentStudio.builder.tabs.tts.duplicatePrimaryBody",
                "is already set as the fallback voice. Please choose a different primary voice, or change the fallback first."
              )
        }
      />
    </TabPanel>
  );
}
