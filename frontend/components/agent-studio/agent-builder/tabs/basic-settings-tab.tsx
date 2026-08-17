"use client";

import { useState } from "react";
import { PlayCircle, Loader2 } from "lucide-react";
import { TealButton } from "@/components/agent-studio/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";
import { generateLLMReply } from "@/lib/api/llm";
import type { AgentRecord } from "@/lib/api/agents";
import { clients } from "@/lib/calls-data";
import { Field, Select } from "./shared";

const DEFAULT_PREVIEW_PROVIDER = "openai-gpt-4o-mini";

const INDUSTRY_SUGGESTIONS = [
  "Healthcare",
  "Education",
  "Real Estate",
  "E-commerce & Retail",
  "Banking & Finance",
  "Insurance",
  "Travel & Hospitality",
  "SaaS / Technology",
  "Logistics",
];

export function BasicSettingsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [utterance, setUtterance] = useState("How much is the application fee this year?");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  async function runPreview() {
    setPreviewing(true);
    setPreviewError(null);
    try {
      const { reply } = await generateLLMReply({
        providerId: agent.llmPrimary || DEFAULT_PREVIEW_PROVIDER,
        systemPrompt: agent.systemPrompt ?? "",
        messages: [{ role: "user", content: utterance }],
        temperature: agent.temperature,
        maxTokens: agent.maxTokens,
      });
      setPreview(reply);
    } catch {
      setPreviewError(
        t("agentStudio.builder.tabs.basicSettings.previewError", "Couldn't generate a preview — check the LLM provider is configured.")
      );
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-12 gap-0 overflow-hidden">
      {/* Identity + prompt editor — 6 cols */}
      <div className="col-span-6 flex h-full min-h-0 flex-col gap-4 overflow-y-auto border-r border-ink/10 p-6 dark:border-white/10">
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.builder.tabs.basicSettings.description", "Configure the fundamental settings for your agent including name, status, and main prompt.")}
        </p>

        <Field label={t("agentStudio.builder.tabs.basicSettings.agentName", "Agent Name")}>
          <input
            value={agent.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={t("agentStudio.builder.tabs.basicSettings.agentNamePlaceholder", "Enter a descriptive name for your agent")}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t("agentStudio.builder.tabs.basicSettings.client", "Client")}>
            <input
              list="basic-settings-client-suggestions"
              value={agent.client}
              onChange={(e) => onChange({ client: e.target.value })}
              placeholder={t("agentStudio.builder.tabs.basicSettings.clientPlaceholder", "e.g. Horizon Institute of Technology")}
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
            <datalist id="basic-settings-client-suggestions">
              {clients.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label={t("agentStudio.builder.tabs.basicSettings.industry", "Industry")}>
            <input
              list="basic-settings-industry-suggestions"
              value={agent.industry ?? ""}
              onChange={(e) => onChange({ industry: e.target.value })}
              placeholder={t("agentStudio.builder.tabs.basicSettings.industryPlaceholder", "e.g. Education")}
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
            <datalist id="basic-settings-industry-suggestions">
              {INDUSTRY_SUGGESTIONS.map((i) => (
                <option key={i} value={i} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field label={t("agentStudio.builder.tabs.basicSettings.type", "Type")}>
          <Select
            value={agent.type === "inbound" ? "Inbound" : "Outbound"}
            onChange={(v) => onChange({ type: v === "Inbound" ? "inbound" : "outbound" })}
            options={["Inbound", "Outbound"]}
          />
        </Field>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-1.5 flex shrink-0 items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.basicSettings.mainPrompt", "Main Prompt")}
            </label>
            <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {(agent.systemPrompt ?? "").length} {t("agentStudio.builder.tabs.basicSettings.chars", "chars")}
            </span>
          </div>
          <textarea
            value={agent.systemPrompt ?? ""}
            onChange={(e) => onChange({ systemPrompt: e.target.value })}
            placeholder={t("agentStudio.builder.tabs.basicSettings.mainPromptPlaceholder", "Describe the agent's role, goals, and constraints…")}
            className="scrollbar-thin min-h-[8rem] w-full flex-1 resize-none rounded-xl bg-base px-4 py-3 font-mono text-sm leading-relaxed text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-3">
          <Field label={t("agentStudio.builder.tabs.basicSettings.personaName", "Persona Name")}>
            <input
              value={agent.personaName ?? ""}
              onChange={(e) => onChange({ personaName: e.target.value })}
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>
          <Field label={t("agentStudio.builder.tabs.basicSettings.personaTone", "Persona Tone")}>
            <input
              value={agent.personaTone ?? ""}
              onChange={(e) => onChange({ personaTone: e.target.value })}
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>
        </div>
      </div>

      {/* Sample-utterance live preview — 6 cols */}
      <div className="col-span-6 flex h-full min-h-0 flex-col gap-4 p-6">
        <label className="shrink-0 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.builder.tabs.basicSettings.sampleUtterancePreview", "Sample-Utterance Preview")}
        </label>
        <div className="flex shrink-0 items-center gap-2">
          <input
            value={utterance}
            onChange={(e) => setUtterance(e.target.value)}
            placeholder={t("agentStudio.builder.tabs.basicSettings.utterancePlaceholder", "Type a caller utterance to preview…")}
            className="flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <TealButton onClick={runPreview} disabled={previewing}>
            {previewing ? <Loader2 size={14} className="animate-spin" /> : <PlayCircle size={14} />}
            {t("agentStudio.builder.tabs.basicSettings.preview", "Preview")}
          </TealButton>
        </div>

        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-accent-blue-500 px-3.5 py-2 text-sm text-white">
              {utterance}
            </div>
          </div>
          {previewError ? (
            <p className="text-xs text-status-danger-text dark:text-status-danger">{previewError}</p>
          ) : preview ? (
            <div className="flex justify-start">
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-gradient-orchestration px-3.5 py-2 text-sm text-white">
                {preview}
              </div>
            </div>
          ) : (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t(
                "agentStudio.builder.tabs.basicSettings.previewHint",
                "Click Preview to see how the current prompt would respond — this calls the real LLM provider, not model memory or a canned reply."
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
