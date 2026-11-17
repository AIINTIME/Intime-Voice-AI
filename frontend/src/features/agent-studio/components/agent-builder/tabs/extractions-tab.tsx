"use client";

import { useState } from "react";
import { ListTree, Loader2, Sparkles, Info } from "lucide-react";
import {
  Field,
  LabeledSelect,
  RepeatableList,
  SectionHeading,
  SectionHint,
  TabPanel,
  TextAreaField,
} from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import { generateLLMReply } from "@/features/agent-studio/api/llm";
import type { AgentRecord, ExtractionField } from "@/features/agent-studio/api/agents";

const DEFAULT_SUMMARY_PROVIDER = "openai-gpt-4o-mini";

const FIELD_TYPES: { value: ExtractionField["type"]; label: string }[] = [
  { value: "string", label: "String" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Boolean" },
  { value: "single_select", label: "Single select" },
  { value: "array", label: "Array" },
  { value: "object", label: "Object" },
];

// Analysis runs against the call's text transcript only — there is no audio-based analysis in
// this product, so this default deliberately doesn't claim one. These are ADDITIONAL rules
// appended after the schema-derived field list/instructions (see backend's
// post_call_analysis.py::_build_extraction_system_prompt) — not a replacement for the schema.
const DEFAULT_ANALYSIS_PROMPT = `Additional rules for the analyst reading this call's transcript:

- Never infer a value the conversation does not support. When the caller did not state something, return null rather than a plausible guess.
- Normalise dates to DD/MM/YYYY and times to 24h HH:MM.
- If the caller and agent discussed a field but never reached a clear conclusion, prefer null over a guess.`;

const GUIDELINES = [
  {
    title: "Field types",
    items: [
      "string — free-text values captured verbatim from the conversation.",
      "number — numeric values only; the analyst coerces spoken numerals.",
      "boolean — true/false outcomes, e.g. whether consent was given.",
      "single select — the analyst picks exactly one of your enum values.",
      "array / object — nested output for multi-part answers.",
    ],
  },
  {
    title: "Best practices",
    items: [
      "Use clear, descriptive property names — they become the JSON keys.",
      "Write a description that tells the analyst exactly how to decide the value.",
      "Provide detailed descriptions to help the AI understand what to extract.",
      "Use single select when the answer must come from a fixed list.",
      "Keep field counts tight — every extra field costs latency and tokens.",
    ],
  },
];

function newField(): ExtractionField {
  return { name: "", type: "string", required: false, description: "", enumValues: [] };
}

/** Older rows predate `description`/`enumValues`, so normalise on read rather than assuming
 *  every stored field already has the current shape. */
function normalize(fields: ExtractionField[] | null): ExtractionField[] {
  return (fields ?? []).map((f) => ({
    name: f.name ?? "",
    type: f.type ?? "string",
    required: f.required ?? false,
    description: f.description ?? "",
    enumValues: f.enumValues ?? [],
  }));
}

export function ExtractionsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const fields = normalize(agent.extractionSchema);

  function setFields(next: ExtractionField[]) {
    onChange({ extractionSchema: next });
  }

  async function generateSummary() {
    setGenerating(true);
    setGenerateError(null);
    try {
      const { reply } = await generateLLMReply({
        providerId: agent.llmPrimary || DEFAULT_SUMMARY_PROVIDER,
        systemPrompt:
          "Summarise the following voice-agent system prompt into a compact brief for a post-call analyst: the agent's goal, what it asks the caller, and the outcomes worth recording. Under 200 words, no preamble.",
        messages: [{ role: "user", content: agent.systemPrompt ?? "" }],
        temperature: 0.2,
        maxTokens: 400,
      });
      onChange({ agentPromptSummary: reply });
    } catch {
      setGenerateError(
        t(
          "agentStudio.builder.tabs.extractions.generateError",
          "Couldn't generate a summary — check the LLM provider is configured."
        )
      );
    } finally {
      setGenerating(false);
    }
  }

  return (
    <TabPanel>
      <SectionHeading icon={ListTree}>
        {t("agentStudio.builder.tabs.extractions.sectionTitle", "Post-Call Analysis Configuration")}
      </SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.extractions.description",
          "Configure automated analysis of call conversations to extract insights and structured data."
        )}
      </SectionHint>

      <div className="flex items-start gap-2 rounded-xl bg-accent-blue-50 px-4 py-3 dark:bg-accent-blue-500/10">
        <Info size={15} className="mt-0.5 shrink-0 text-accent-blue-600 dark:text-accent-blue-300" />
        <p className="text-xs leading-relaxed text-accent-blue-700 dark:text-accent-blue-200">
          {t(
            "agentStudio.builder.tabs.extractions.note",
            "Post-call analysis uses the LLM to extract structured information from the call transcript. Configure the fields and instructions below to customise what gets captured, and the results land on each Call record."
          )}
        </p>
      </div>

      <Field
        label={t("agentStudio.builder.tabs.extractions.analysisPrompt", "Analysis System Prompt")}
        hint={t(
          "agentStudio.builder.tabs.extractions.analysisPromptHint",
          "Extra instructions for the analyst, added on top of the Analysis Fields below — the fields still define what's actually extracted."
        )}
      >
        <div className="mb-1.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChange({ analysisSystemPrompt: DEFAULT_ANALYSIS_PROMPT })}
            className="rounded-lg bg-accent-violet-50 px-2.5 py-1 text-[11px] font-medium text-accent-violet-700 hover:brightness-95 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
          >
            {t("agentStudio.builder.tabs.extractions.loadDefault", "Load Default")}
          </button>
          <button
            type="button"
            onClick={() => onChange({ analysisSystemPrompt: "" })}
            className="rounded-lg bg-ink/5 px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
          >
            {t("agentStudio.builder.tabs.extractions.clear", "Clear")}
          </button>
        </div>
        <textarea
          value={agent.analysisSystemPrompt ?? ""}
          rows={8}
          onChange={(e) => onChange({ analysisSystemPrompt: e.target.value })}
          placeholder={t(
            "agentStudio.builder.tabs.extractions.analysisPromptPlaceholder",
            "Describe how the analyst should read the call and fill the schema…"
          )}
          className="scrollbar-thin w-full resize-y px-3.5 py-2.5 font-mono text-xs leading-relaxed text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
        />
      </Field>

      <Field
        label={t("agentStudio.builder.tabs.extractions.promptSummary", "Agent Prompt Summary")}
        hint={t(
          "agentStudio.builder.tabs.extractions.promptSummaryHint",
          "Read-only. Regenerate whenever the agent prompt changes so the analyst doesn't have to carry the full prompt."
        )}
      >
        <div className="mb-1.5 flex items-center justify-end">
          <button
            type="button"
            onClick={generateSummary}
            disabled={generating || !agent.systemPrompt}
            className="flex items-center gap-1.5 rounded-lg bg-accent-violet-50 px-2.5 py-1 text-[11px] font-medium text-accent-violet-700 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
            title={!agent.systemPrompt ? t("agentStudio.builder.tabs.extractions.needPrompt", "Write a main prompt first") : undefined}
          >
            {generating ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
            {t("agentStudio.builder.tabs.extractions.generate", "Generate")}
          </button>
        </div>
        <div className="scrollbar-thin max-h-40 overflow-y-auto px-3 py-2 text-xs leading-relaxed text-ink dark:text-ink-dark rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
          {agent.agentPromptSummary ?? (
            <span className="text-ink-muted dark:text-ink-dark-muted">
              {t(
                "agentStudio.builder.tabs.extractions.noSummary",
                "No summary generated yet — analysis runs with no extra context about this agent until you generate one."
              )}
            </span>
          )}
        </div>
        {generateError && <p className="mt-1 text-xs text-status-danger-text dark:text-status-danger">{generateError}</p>}
      </Field>

      <SectionHeading>{t("agentStudio.builder.tabs.extractions.analysisFields", "Analysis Fields")}</SectionHeading>

      <RepeatableList<ExtractionField>
        items={fields}
        onChange={setFields}
        makeNew={newField}
        addLabel={t("agentStudio.builder.tabs.extractions.addField", "Add Field")}
        emptyIcon={ListTree}
        emptyTitle={t("agentStudio.builder.tabs.extractions.emptyTitle", "No analysis fields")}
        emptyBody={t(
          "agentStudio.builder.tabs.extractions.emptyBody",
          "Add a field to extract structured data from every call — dates, outcomes, contact details."
        )}
        itemTitle={(field, i) => field.name || `${t("agentStudio.builder.tabs.extractions.field", "Field")} ${i + 1}`}
        renderItem={(field, update) => (
          <>
            <Field label={t("agentStudio.builder.tabs.extractions.propertyName", "Property Name")}>
              <input
                value={field.name}
                onChange={(e) => update({ name: e.target.value })}
                placeholder="counselling_date"
                className="px-3.5 py-2.5 font-mono text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
              />
            </Field>

            <Field label={t("agentStudio.builder.tabs.extractions.type", "Type")}>
              <LabeledSelect
                value={field.type}
                onChange={(v) => update({ type: v })}
                options={FIELD_TYPES}
              />
            </Field>

            <TextAreaField
              label={t("agentStudio.builder.tabs.extractions.fieldDescription", "Description")}
              value={field.description}
              onChange={(v) => update({ description: v })}
              rows={2}
              placeholder={t(
                "agentStudio.builder.tabs.extractions.fieldDescriptionPlaceholder",
                "Tell the analyst exactly how to decide this value…"
              )}
            />

            {field.type === "single_select" && (
              <Field
                label={t("agentStudio.builder.tabs.extractions.enumValues", "Enum Values")}
                hint={t(
                  "agentStudio.builder.tabs.extractions.enumValuesHint",
                  "The analyst picks exactly one of these."
                )}
              >
                <div className="flex flex-col gap-2">
                  {field.enumValues.map((value, vi) => (
                    <div key={vi} className="flex items-center gap-2">
                      <input
                        value={value}
                        onChange={(e) =>
                          update({ enumValues: field.enumValues.map((v, j) => (j === vi ? e.target.value : v)) })
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs text-ink outline-none dark:text-ink-dark rounded-[10px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                      />
                      <button
                        type="button"
                        onClick={() => update({ enumValues: field.enumValues.filter((_, j) => j !== vi) })}
                        className="rounded-lg px-2 py-1 text-[11px] text-ink-muted hover:text-status-danger-text dark:text-ink-dark-muted"
                      >
                        {t("common.remove", "Remove")}
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => update({ enumValues: [...field.enumValues, ""] })}
                    className="self-start text-xs font-medium text-accent-violet-600 hover:underline dark:text-accent-violet-300"
                  >
                    + {t("agentStudio.builder.tabs.extractions.addEnumValue", "Add Enum Value")}
                  </button>
                </div>
              </Field>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => update({ required: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-accent-violet-500"
              />
              {t("agentStudio.builder.tabs.extractions.required", "Required — the analyst must return a value")}
            </label>
          </>
        )}
      />

      <div className="p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
        <p className="mb-2 text-sm font-semibold text-ink dark:text-ink-dark">
          {t("agentStudio.builder.tabs.extractions.guidelines", "Configuration Guidelines")}
        </p>
        {GUIDELINES.map((group) => (
          <div key={group.title} className="mb-3 last:mb-0">
            <p className="mb-1 text-xs font-semibold text-ink dark:text-ink-dark">{group.title}</p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item} className="flex gap-1.5 text-xs text-ink-muted dark:text-ink-dark-muted">
                  <span className="text-accent-violet-500">•</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </TabPanel>
  );
}
