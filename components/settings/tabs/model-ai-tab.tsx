"use client";

import { useState } from "react";
import { SettingsSection, SaveButton } from "@/components/settings/settings-section";
import { FormField, Select } from "@/components/settings/form-field";
import { modelAiPreferences, providerOptions, type ProviderCategory } from "@/lib/mock-data";

const blocks: { key: ProviderCategory; label: string }[] = [
  { key: "llm", label: "Default LLM" },
  { key: "stt", label: "Default STT" },
  { key: "tts", label: "Default TTS" },
];

function ProviderChip({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent-teal-50 px-2.5 py-1 text-[11px] font-semibold text-accent-teal-700 dark:bg-accent-teal-500/15 dark:text-accent-teal-300">
      {children}
    </span>
  );
}

export function ModelAiTab() {
  const [prefs, setPrefs] = useState(modelAiPreferences);
  const [saved, setSaved] = useState(false);

  const update = (key: ProviderCategory, field: "primary" | "fallback", value: string) => {
    setPrefs((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <SettingsSection
      title="Model & AI preferences"
      description="Org-level defaults new agents inherit for LLM, STT, and TTS."
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="flex flex-col gap-5">
        {blocks.map((block) => (
          <div
            key={block.key}
            className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark"
          >
            <div className="mb-3 flex items-center gap-2">
              <h4 className="text-sm font-semibold text-ink dark:text-ink-dark">{block.label}</h4>
              <ProviderChip>{prefs[block.key].primary}</ProviderChip>
            </div>
            <div className="grid max-w-xl grid-cols-2 gap-4">
              <FormField label="Primary provider">
                <Select
                  value={prefs[block.key].primary}
                  onChange={(v) => update(block.key, "primary", v)}
                  options={providerOptions[block.key].map((p) => ({ label: p, value: p }))}
                />
              </FormField>
              <FormField label="Fallback provider">
                <Select
                  value={prefs[block.key].fallback}
                  onChange={(v) => update(block.key, "fallback", v)}
                  options={providerOptions[block.key].map((p) => ({ label: p, value: p }))}
                />
              </FormField>
            </div>
          </div>
        ))}

        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          New agents inherit these defaults. Change per-agent in Agent Studio if needed.
        </p>

        <div className="flex items-center gap-3">
          <SaveButton onClick={handleSave} saved={saved} />
        </div>
      </div>
    </SettingsSection>
  );
}
