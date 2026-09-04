"use client";

import { useEffect, useMemo, useState } from "react";
import { Music, Play, Pause } from "lucide-react";
import { LabeledSelect, RepeatableList, SectionHeading, SectionHint, TabPanel, Toggle } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, BackgroundAudioConfig } from "@/features/agent-studio/api/agents";

const AUDIO_TYPES = [
  { value: "ambient", label: "Ambient Sound" },
  { value: "hold_music", label: "Hold Music" },
  { value: "custom_url", label: "Custom URL" },
];

/** Bundled clips. `custom_url` rows ignore this list and use the free-text URL instead. */
const AUDIO_CLIPS = [
  { value: "office_ambience", label: "Office Ambience", url: "https://cdn.jsdelivr.net/gh/anars/blank-audio/2-seconds-of-silence.mp3" },
  { value: "call_center", label: "Call Center", url: "https://cdn.jsdelivr.net/gh/anars/blank-audio/2-seconds-of-silence.mp3" },
  { value: "quiet_room", label: "Quiet Room", url: "https://cdn.jsdelivr.net/gh/anars/blank-audio/2-seconds-of-silence.mp3" },
];

function newConfig(): BackgroundAudioConfig {
  return { audioType: "ambient", audioClip: "office_ambience", volume: 1, probability: 0.7 };
}

/** The tab used to hold a single URL + volume. Those columns still exist, so an agent saved
 *  under the old form is lifted into the first row here rather than silently disappearing. */
function migrateLegacy(agent: AgentRecord): BackgroundAudioConfig[] {
  if (agent.backgroundAudioConfigs?.length) return agent.backgroundAudioConfigs;
  if (!agent.backgroundAudioUrl) return [];
  return [
    {
      audioType: "custom_url",
      audioClip: agent.backgroundAudioUrl,
      volume: agent.backgroundAudioVolume,
      probability: 1,
    },
  ];
}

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

  const configs = useMemo(() => migrateLegacy(agent), [agent]);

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

  function clipUrl(config: BackgroundAudioConfig): string {
    if (config.audioType === "custom_url") return config.audioClip;
    return AUDIO_CLIPS.find((c) => c.value === config.audioClip)?.url ?? "";
  }

  function togglePreview(index: number, config: BackgroundAudioConfig) {
    if (!audioEl) return;
    if (playingIndex === index) {
      audioEl.pause();
      setPlayingIndex(null);
      return;
    }
    const url = clipUrl(config);
    if (!url) return;
    audioEl.src = url;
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
          "Configure background audio that plays during conversations. Each configuration has a probability of being selected during the call."
        )}
      </SectionHint>

      <Toggle
        label={t("agentStudio.builder.tabs.backgroundAudio.enabled", "Enable Background Audio")}
        checked={agent.backgroundAudioEnabled}
        onChange={(v) => onChange({ backgroundAudioEnabled: v })}
        description={t(
          "agentStudio.builder.tabs.backgroundAudio.enabledHint",
          "Master switch. When off, no background track is mixed under the agent's voice."
        )}
      />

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
            "Add a configuration to play ambient sound or hold music during calls."
          )}
          itemTitle={(config) =>
            AUDIO_TYPES.find((a) => a.value === config.audioType)?.label ??
            t("agentStudio.builder.tabs.backgroundAudio.configuration", "Configuration")
          }
          renderItem={(config, update, index) => (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.audioType", "Audio Type")}
                </label>
                <LabeledSelect
                  value={config.audioType}
                  onChange={(v) => update({ audioType: v })}
                  options={AUDIO_TYPES}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.audioClip", "Audio Clip")}
                </label>
                {config.audioType === "custom_url" ? (
                  <input
                    value={config.audioClip}
                    onChange={(e) => update({ audioClip: e.target.value })}
                    placeholder="https://example.com/office-ambience.mp3"
                    className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                  />
                ) : (
                  <LabeledSelect
                    value={config.audioClip}
                    onChange={(v) => update({ audioClip: v })}
                    options={AUDIO_CLIPS.map((c) => ({ value: c.value, label: c.label }))}
                  />
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.volume", "Volume")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={config.volume}
                  onChange={(e) => update({ volume: Number(e.target.value) })}
                  className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                  {t("agentStudio.builder.tabs.backgroundAudio.probability", "Probability")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={config.probability}
                  onChange={(e) => update({ probability: Number(e.target.value) })}
                  className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                />
              </div>

              <div className="col-span-2 flex items-center justify-between">
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t(
                    "agentStudio.builder.tabs.backgroundAudio.probabilityHint",
                    "Chance this clip is picked for a given call (0–1)."
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => togglePreview(index, config)}
                  disabled={!clipUrl(config)}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-3 py-1.5 text-xs font-medium text-accent-teal-700 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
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
