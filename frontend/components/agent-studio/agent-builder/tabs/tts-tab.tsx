"use client";

import { useEffect, useState } from "react";
import { Volume2, Play, Loader2 } from "lucide-react";
import { Field, ProviderSelect, TabPanel, SectionHeading } from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { getProviderCatalog, type ProviderInfo } from "@/lib/api/providers";
import { synthesizeSpeech } from "@/lib/api/tts";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/lib/api/agents";

const SAMPLE_TEXT = "Hi, this is your voice agent. This is a sample of how I sound.";

export function TtsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(providers);

  useEffect(() => {
    getProviderCatalog()
      .then((catalog) => setProviders(catalog.tts))
      .catch(() => setProviders([]));
  }, []);

  async function play(providerId: string) {
    setError(null);
    setPlayingId(providerId);
    try {
      const blob = await synthesizeSpeech(providerId, SAMPLE_TEXT);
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

  return (
    <TabPanel>
      <SectionHeading icon={Volume2}>{t("agentStudio.builder.tabs.tts.sectionTitle", "Text-to-Speech")}</SectionHeading>
      <Field label={t("agentStudio.builder.tabs.tts.primaryVoice", "Primary Voice")}>
        <ProviderSelect
          value={agent.ttsPrimaryVoice}
          onChange={guard(agent.ttsFallbackVoice, "primary", (v) => onChange({ ttsPrimaryVoice: v }))}
          options={providers}
        />
      </Field>
      <Field
        label={t("agentStudio.builder.tabs.tts.fallbackVoice", "Fallback Voice")}
        hint={t("agentStudio.builder.tabs.tts.fallbackVoiceHint", "Used if the primary voice provider fails to synthesize within budget.")}
      >
        <ProviderSelect
          value={agent.ttsFallbackVoice}
          onChange={guard(agent.ttsPrimaryVoice, "fallback", (v) => onChange({ ttsFallbackVoice: v }))}
          options={providers}
        />
        {duplicated(agent.ttsPrimaryVoice, agent.ttsFallbackVoice) && (
          <DuplicateFallbackWarning
            message={t(
              "agentStudio.builder.tabs.tts.duplicateInline",
              "The fallback is the same as the primary voice. Pick a different one."
            )}
          />
        )}
      </Field>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.builder.tabs.tts.samplePlayback", "Sample Playback")}
        </p>
        <div className="flex flex-col gap-2">
          {providers.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-xl bg-base px-4 py-2.5 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <span className="text-sm text-ink dark:text-ink-dark">{p.label}</span>
              <button
                onClick={() => play(p.id)}
                disabled={!p.configured || playingId === p.id}
                className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-3 py-1.5 text-xs font-medium text-accent-teal-700 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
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
        </div>
        {error && <p className="mt-2 text-xs text-status-danger-text dark:text-status-danger">{error}</p>}
      </div>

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
