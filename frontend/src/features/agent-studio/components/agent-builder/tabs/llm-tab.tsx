"use client";

import { useEffect, useState } from "react";
import { Cpu } from "lucide-react";
import {
  Collapsible,
  Field,
  LabeledSelect,
  ModelNote,
  NumberField,
  ProviderSelect,
  SectionHeading,
  SectionHint,
  SliderField,
  TabPanel,
  Toggle,
} from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { PROVIDER_NOTES } from "./provider-notes";
import { getProviderCatalog, type ProviderInfo } from "@/features/agent-studio/api/providers";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, ThinkingLevel } from "@/features/agent-studio/api/agents";

const THINKING_LEVELS: { value: ThinkingLevel; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export function LlmTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(providers);

  useEffect(() => {
    getProviderCatalog()
      .then((catalog) => setProviders(catalog.llm))
      .catch(() => setProviders([]));
  }, []);

  const primaryNote = agent.llmPrimary ? PROVIDER_NOTES[agent.llmPrimary] : undefined;
  const fallbackNote = agent.llmFallback ? PROVIDER_NOTES[agent.llmFallback] : undefined;

  return (
    <TabPanel>
      <SectionHeading icon={Cpu}>
        {t("agentStudio.builder.tabs.llm.sectionTitle", "Language Model (LLM)")}
      </SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.llm.description",
          "Configure the primary and fallback language models for generating responses."
        )}
      </SectionHint>

      <Field
        label={t("agentStudio.builder.tabs.llm.primaryModel", "Primary LLM Model")}
        hint={t("agentStudio.builder.tabs.llm.primaryModelHint", "The primary language model used for generating responses.")}
      >
        <ProviderSelect
          value={agent.llmPrimary}
          onChange={guard(agent.llmFallback, "primary", (v) => onChange({ llmPrimary: v }))}
          options={providers}
        />
      </Field>

      <Collapsible label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}>
        {primaryNote && <ModelNote title={primaryNote.title}>{primaryNote.body}</ModelNote>}

        <SliderField
          label={t("agentStudio.builder.tabs.llm.temperature", "Temperature")}
          value={agent.temperature}
          onChange={(v) => onChange({ temperature: v })}
          min={0}
          max={1}
          step={0.05}
        />
        <NumberField
          label={t("agentStudio.builder.tabs.llm.maxTokens", "Max output tokens")}
          value={agent.maxTokens}
          onChange={(v) => onChange({ maxTokens: v })}
          min={64}
          max={4096}
          step={64}
          hint={t("agentStudio.builder.tabs.llm.maxTokensHint", "Maximum number of tokens to generate.")}
        />
        <Toggle
          label={t("agentStudio.builder.tabs.llm.thinking", "Thinking")}
          checked={agent.llmThinkingEnabled}
          onChange={(v) => onChange({ llmThinkingEnabled: v })}
          description={t("agentStudio.builder.tabs.llm.thinkingHint", "Extended thinking for reasoning tasks.")}
        />
        {agent.llmThinkingEnabled && (
          <Field
            label={t("agentStudio.builder.tabs.llm.thinkingLevel", "Thinking level")}
            hint={t("agentStudio.builder.tabs.llm.thinkingLevelHint", "Amount of reasoning effort.")}
          >
            <LabeledSelect
              value={agent.llmThinkingLevel}
              onChange={(v) => onChange({ llmThinkingLevel: v })}
              options={THINKING_LEVELS}
            />
          </Field>
        )}
      </Collapsible>

      <Field
        label={t("agentStudio.builder.tabs.llm.fallbackModel", "Fallback LLM Model")}
        hint={t("agentStudio.builder.tabs.llm.fallbackModelHint", "Optional fallback model if the primary model fails.")}
      >
        <ProviderSelect
          value={agent.llmFallback}
          onChange={guard(agent.llmPrimary, "fallback", (v) => onChange({ llmFallback: v }))}
          options={providers}
        />
        {duplicated(agent.llmPrimary, agent.llmFallback) && (
          <DuplicateFallbackWarning
            message={t(
              "agentStudio.builder.tabs.llm.duplicateInline",
              "The fallback is the same as the primary model. Pick a different one."
            )}
          />
        )}
      </Field>

      <Collapsible label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}>
        {fallbackNote && <ModelNote title={fallbackNote.title}>{fallbackNote.body}</ModelNote>}

        <SliderField
          label={t("agentStudio.builder.tabs.llm.fallbackTemperature", "Temperature")}
          value={agent.llmFallbackTemperature}
          onChange={(v) => onChange({ llmFallbackTemperature: v })}
          min={0}
          max={1}
          step={0.05}
        />
        <NumberField
          label={t("agentStudio.builder.tabs.llm.fallbackMaxTokens", "Max completion tokens")}
          value={agent.llmFallbackMaxTokens}
          onChange={(v) => onChange({ llmFallbackMaxTokens: v })}
          min={64}
          max={8192}
          step={64}
          hint={t(
            "agentStudio.builder.tabs.llm.fallbackMaxTokensHint",
            "Maximum number of tokens to generate in the response."
          )}
        />
        <Field
          label={t("agentStudio.builder.tabs.llm.reasoningEffort", "Reasoning effort")}
          hint={t(
            "agentStudio.builder.tabs.llm.reasoningEffortHint",
            "Amount of additional reasoning budget to allocate."
          )}
        >
          <LabeledSelect
            value={agent.llmFallbackReasoningEffort}
            onChange={(v) => onChange({ llmFallbackReasoningEffort: v })}
            options={THINKING_LEVELS}
          />
        </Field>
      </Collapsible>

      <FallbackConflictDialog
        conflict={conflict}
        onClose={dismiss}
        label={conflict ? labelFor(conflict.id) : ""}
        title={t("agentStudio.builder.tabs.llm.duplicateTitle", "Pick a different model")}
        body={
          conflict?.slot === "fallback"
            ? t(
                "agentStudio.builder.tabs.llm.duplicateFallbackBody",
                "is already set as the primary model. A fallback only helps if it's a different model — otherwise a failing call would just retry the same one. Please select a different fallback model."
              )
            : t(
                "agentStudio.builder.tabs.llm.duplicatePrimaryBody",
                "is already set as the fallback model. Please choose a different primary model, or change the fallback first."
              )
        }
      />
    </TabPanel>
  );
}
