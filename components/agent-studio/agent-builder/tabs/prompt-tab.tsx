"use client";

import { useState } from "react";
import { PlayCircle } from "lucide-react";
import { TealButton } from "@/components/agent-studio/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";

export function PromptTab({ promptText }: { promptText: string }) {
  const t = useT();
  const [prompt, setPrompt] = useState(promptText);
  const [utterance, setUtterance] = useState("How much is the application fee this year?");
  const [preview, setPreview] = useState<string | null>(null);

  function runPreview() {
    setPreview(
      "The application fee for Fall 2026 is ₹1,500 — that's waived if you qualify for our merit scholarship pre-screen. Would you like me to check your eligibility?"
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-12 gap-0 overflow-hidden">
      {/* Prompt editor — 6 cols */}
      <div className="col-span-6 flex h-full min-h-0 flex-col gap-4 overflow-y-auto border-r border-ink/10 p-6 dark:border-white/10">
        <div className="flex min-h-0 flex-1 flex-col">
          <label className="mb-1.5 block shrink-0 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.prompt.systemPrompt", "System Prompt")}
          </label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="scrollbar-thin min-h-[10rem] w-full flex-1 resize-none rounded-xl bg-base px-4 py-3 font-mono text-sm leading-relaxed text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-3">
          <Field label={t("agentStudio.builder.tabs.prompt.personaName", "Persona Name")}>
            <input
              defaultValue="Aria"
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>
          <Field label={t("agentStudio.builder.tabs.prompt.personaTone", "Persona Tone")}>
            <input
              defaultValue="Warm, concise, unhurried"
              className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>
        </div>
      </div>

      {/* Sample-utterance live preview — 6 cols */}
      <div className="col-span-6 flex h-full min-h-0 flex-col gap-4 p-6">
        <label className="shrink-0 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.builder.tabs.prompt.sampleUtterancePreview", "Sample-Utterance Preview")}
        </label>
        <div className="flex shrink-0 items-center gap-2">
          <input
            value={utterance}
            onChange={(e) => setUtterance(e.target.value)}
            placeholder={t("agentStudio.builder.tabs.prompt.utterancePlaceholder", "Type a caller utterance to preview…")}
            className="flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <TealButton onClick={runPreview}>
            <PlayCircle size={14} /> {t("agentStudio.builder.tabs.prompt.preview", "Preview")}
          </TealButton>
        </div>

        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-accent-blue-500 px-3.5 py-2 text-sm text-white">
              {utterance}
            </div>
          </div>
          {preview ? (
            <div className="flex justify-start">
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-gradient-orchestration px-3.5 py-2 text-sm text-white">
                {preview}
              </div>
            </div>
          ) : (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t(
                "agentStudio.builder.tabs.prompt.previewHint",
                "Click Preview to see how the current prompt would respond — this uses the attached Knowledge Base, not model memory."
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
