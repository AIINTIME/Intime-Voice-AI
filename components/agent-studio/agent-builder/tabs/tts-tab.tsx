"use client";

import { useState } from "react";
import { Volume2, Play } from "lucide-react";
import { Field, Select, TabPanel, SectionHeading } from "./shared";
import { useT } from "@/lib/i18n/language-provider";

const voices = [
  { id: "v1", name: "Aria (ElevenLabs)", provider: "ElevenLabs" },
  { id: "v2", name: "Kabir (ElevenLabs)", provider: "ElevenLabs" },
  { id: "v3", name: "Standard-A (Fallback TTS)", provider: "Fallback TTS" },
];

export function TtsTab() {
  const t = useT();
  const [primary, setPrimary] = useState("v1");
  const [fallback, setFallback] = useState("v3");
  const [playing, setPlaying] = useState<string | null>(null);

  function play(id: string) {
    setPlaying(id);
    setTimeout(() => setPlaying(null), 1400);
  }

  return (
    <TabPanel>
      <SectionHeading icon={Volume2}>{t("agentStudio.builder.tabs.tts.sectionTitle", "Text-to-Speech")}</SectionHeading>
      <Field label={t("agentStudio.builder.tabs.tts.primaryVoice", "Primary Voice")}>
        <Select
          value={voices.find((v) => v.id === primary)?.name ?? ""}
          onChange={(name) => setPrimary(voices.find((v) => v.name === name)?.id ?? primary)}
          options={voices.map((v) => v.name)}
        />
      </Field>
      <Field
        label={t("agentStudio.builder.tabs.tts.fallbackVoice", "Fallback Voice")}
        hint={t("agentStudio.builder.tabs.tts.fallbackVoiceHint", "Used if the primary voice provider fails to synthesize within budget.")}
      >
        <Select
          value={voices.find((v) => v.id === fallback)?.name ?? ""}
          onChange={(name) => setFallback(voices.find((v) => v.name === name)?.id ?? fallback)}
          options={voices.map((v) => v.name)}
        />
      </Field>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.builder.tabs.tts.samplePlayback", "Sample Playback")}
        </p>
        <div className="flex flex-col gap-2">
          {voices.map((v) => (
            <div key={v.id} className="flex items-center justify-between rounded-xl bg-base px-4 py-2.5 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <span className="text-sm text-ink dark:text-ink-dark">{v.name}</span>
              <button
                onClick={() => play(v.id)}
                className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-3 py-1.5 text-xs font-medium text-accent-teal-700 hover:brightness-95 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
              >
                <Play size={12} />
                {playing === v.id ? t("agentStudio.builder.tabs.tts.playing", "Playing…") : t("agentStudio.builder.tabs.tts.playSample", "Play sample")}
              </button>
            </div>
          ))}
        </div>
      </div>
    </TabPanel>
  );
}
