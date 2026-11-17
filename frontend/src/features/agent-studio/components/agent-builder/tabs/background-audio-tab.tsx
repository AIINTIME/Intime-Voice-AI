"use client";

import { useEffect, useState } from "react";
import { Music, Play, Pause } from "lucide-react";
import { LabeledSelect, RepeatableList, SectionHeading, SectionHint, TabPanel } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, BackgroundAudioConfig } from "@/features/agent-studio/api/agents";
import { backgroundAudioClipUrl, listBackgroundAudioClips, type BackgroundAudioClip } from "@/features/agent-studio/api/background-audio";

const AUDIO_TYPES: { value: BackgroundAudioConfig["audioType"]; label: string }[] = [
  { value: "ambient", label: "Ambient Sound" },
  { value: "thinking", label: "Thinking Sound" },
];

export function BackgroundAudioTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [audioEl] = useState(() => (typeof Audio !== "undefined" ? new Audio() : null));
  const [clips, setClips] = useState<BackgroundAudioClip[]>([]);

  const configs = agent.backgroundAudioConfigs ?? [];

  useEffect(() => {
    listBackgroundAudioClips()
      .then(setClips)
      .catch(() => setClips([]));
  }, []);

  // Stop playback when the tab unmounts, otherwise the preview keeps looping after the user
  // navigates to another tab.
  useEffect(() => {
    return () => {
      audioEl?.pause();
    };
  }, [audioEl]);

  function setConfigs(next: BackgroundAudioConfig[]) {
    onChange({ backgroundAudioConfigs: next });
  }

  function clipsFor(category: BackgroundAudioConfig["audioType"]) {
    return clips.filter((c) => c.category === category);
  }

  function newConfig(): BackgroundAudioConfig {
    const firstAmbient = clipsFor("ambient")[0];
    return { audioType: "ambient", audioClip: firstAmbient?.name ?? "", volume: 1, probability: 0.7 };
  }

  function togglePreview(index: number, config: BackgroundAudioConfig) {
    if (!audioEl || !config.audioClip) return;
    if (playingIndex === index) {
      audioEl.pause();
      setPlayingIndex(null);
      return;
    }
    audioEl.src = backgroundAudioClipUrl(config.audioClip);
    audioEl.volume = Math.min(1, Math.max(0, config.volume));
    audioEl.loop = true;
    audioEl.play().catch(() => setPlayingIndex(null));
    setPlayingIndex(index);
  }

  return (
    <TabPanel>
      <SectionHeading icon={Music}>
        {t("agentStudio.builder.tabs.backgroundAudio.sectionTitle", "Background Audio Settings")}
      </SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.backgroundAudio.description",
          "Configure background audio that plays during conversations. Ambient sound loops for the whole call; thinking sound plays only while the agent is composing a reply."
        )}
      </SectionHint>

      <div>
        <p className="text-sm font-semibold text-ink dark:text-ink-dark">
          {t("agentStudio.builder.tabs.backgroundAudio.configurations", "Audio Configurations")}
        </p>
        <p className="mb-3 text-xs text-ink-muted dark:text-ink-dark-muted">
          {t(
            "agentStudio.builder.tabs.backgroundAudio.configurationsHint",
            "Add background audio configurations with their respective volume and probability settings."
          )}
        </p>

        <RepeatableList<BackgroundAudioConfig>
          items={configs}
          onChange={setConfigs}
          makeNew={newConfig}
          addLabel={t("agentStudio.builder.tabs.backgroundAudio.addConfiguration", "Add Audio Configuration")}
          emptyIcon={Music}
          emptyTitle={t("agentStudio.builder.tabs.backgroundAudio.emptyTitle", "No audio configurations")}
          emptyBody={t(
            "agentStudio.builder.tabs.backgroundAudio.emptyBody",
            "Add a configuration to play ambient sound, or a sound while the agent is thinking."
          )}
          itemTitle={(config) =>
            AUDIO_TYPES.find((a) => a.value === config.audioType)?.label ??
            t("agentStudio.builder.tabs.backgroundAudio.configuration", "Configuration")
          }
          renderItem={(config, update, index) => (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.audioType", "Audio Type")}
                </label>
                <LabeledSelect
                  value={config.audioType}
                  onChange={(v) => {
                    const category = v as BackgroundAudioConfig["audioType"];
                    const stillValid = clipsFor(category).some((c) => c.name === config.audioClip);
                    update({ audioType: category, audioClip: stillValid ? config.audioClip : clipsFor(category)[0]?.name ?? "" });
                  }}
                  options={AUDIO_TYPES}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.audioClip", "Audio Clip")}
                </label>
                <LabeledSelect
                  value={config.audioClip}
                  onChange={(v) => update({ audioClip: v })}
                  options={clipsFor(config.audioType).map((c) => ({ value: c.name, label: c.label }))}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.volume", "Volume")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={config.volume}
                  onChange={(e) => update({ volume: Number(e.target.value) })}
                  className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.probability", "Probability")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={config.probability}
                  onChange={(e) => update({ probability: Number(e.target.value) })}
                  className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                />
              </div>

              <div className="col-span-2 flex items-center justify-between">
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t(
                    "agentStudio.builder.tabs.backgroundAudio.probabilityHint",
                    "Chance this clip is picked for a given call, when more than one config shares the same Audio Type (0–1)."
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => togglePreview(index, config)}
                  disabled={!config.audioClip}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-violet-50 px-3 py-1.5 text-xs font-medium text-accent-violet-700 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
                >
                  {playingIndex === index ? <Pause size={12} /> : <Play size={12} />}
                  {playingIndex === index
                    ? t("common.stop", "Stop")
                    : t("agentStudio.builder.tabs.backgroundAudio.preview", "Preview")}
                </button>
              </div>
            </div>
          )}
        />
      </div>
    </TabPanel>
  );
}
