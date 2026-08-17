"use client";

import { useState } from "react";
import { Music, Play, Pause } from "lucide-react";
import { Field, SliderField, TabPanel, SectionHeading, Toggle } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/lib/api/agents";

export function BackgroundAudioTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const [audioEl] = useState(() => (typeof Audio !== "undefined" ? new Audio() : null));

  function togglePreview() {
    if (!audioEl || !agent.backgroundAudioUrl) return;
    if (playing) {
      audioEl.pause();
      setPlaying(false);
      return;
    }
    audioEl.src = agent.backgroundAudioUrl;
    audioEl.volume = agent.backgroundAudioVolume;
    audioEl.loop = true;
    audioEl.play().catch(() => setPlaying(false));
    audioEl.onended = () => setPlaying(false);
    setPlaying(true);
  }

  return (
    <TabPanel>
      <SectionHeading icon={Music}>{t("agentStudio.builder.tabs.backgroundAudio.sectionTitle", "Background Audio")}</SectionHeading>
      <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
        {t(
          "agentStudio.builder.tabs.backgroundAudio.description",
          "An ambient audio track (e.g. office ambience, hold music) mixed quietly under the agent's voice during the call."
        )}
      </p>

      <Toggle
        label={t("agentStudio.builder.tabs.backgroundAudio.enabled", "Enable Background Audio")}
        checked={agent.backgroundAudioEnabled}
        onChange={(v) => onChange({ backgroundAudioEnabled: v })}
      />

      <Field
        label={t("agentStudio.builder.tabs.backgroundAudio.audioUrl", "Audio URL")}
        hint={t("agentStudio.builder.tabs.backgroundAudio.audioUrlHint", "A direct link to an audio file (mp3/wav). File upload comes later once cloud storage is wired up.")}
      >
        <div className="flex items-center gap-2">
          <input
            value={agent.backgroundAudioUrl ?? ""}
            onChange={(e) => onChange({ backgroundAudioUrl: e.target.value })}
            placeholder="https://example.com/office-ambience.mp3"
            className="flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <button
            onClick={togglePreview}
            disabled={!agent.backgroundAudioUrl}
            className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-3 py-2 text-xs font-medium text-accent-teal-700 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? t("common.stop", "Stop") : t("agentStudio.builder.tabs.backgroundAudio.preview", "Preview")}
          </button>
        </div>
      </Field>

      <SliderField
        label={t("agentStudio.builder.tabs.backgroundAudio.volume", "Volume")}
        value={Math.round(agent.backgroundAudioVolume * 100)}
        onChange={(v) => onChange({ backgroundAudioVolume: v / 100 })}
        min={0}
        max={100}
        unit="%"
      />
    </TabPanel>
  );
}
