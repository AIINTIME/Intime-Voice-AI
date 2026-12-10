"use client";

import { Cpu, Layers, Shield, Thermometer } from "lucide-react";
import {
  Collapsible,
  Field,
  ModelNote,
  NumberField,
  ModelPickerCard,
  ProviderModelSelect,
  SectionHeading,
  SliderField,
  TabPanel,
  ModelPair,
} from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { PROVIDER_NOTES } from "./provider-notes";
import { useAllocatedCatalog } from "./use-allocated-catalog";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";

export function LlmTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const { catalog, flat, loaded } = useAllocatedCatalog("llm");
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(flat);

  const primaryNote = agent.llmPrimary ? PROVIDER_NOTES[agent.llmPrimary] : undefined;
  const fallbackNote = agent.llmFallback ? PROVIDER_NOTES[agent.llmFallback] : undefined;

  return (
    <TabPanel wide>
      <SectionHeading
        icon={Cpu}
        hint={t(
          "agentStudio.builder.tabs.llm.description",
          "Configure the primary and fallback language models for generating responses."
        )}
      >
        {t("agentStudio.builder.tabs.llm.sectionTitle", "Language Model (LLM)")}
      </SectionHeading>

      <ModelPair
        primary={
          <>
            <ModelPickerCard icon={Layers} title={t("agentStudio.builder.tabs.llm.primaryModel", "Primary LLM Model")} description={t("agentStudio.builder.tabs.llm.primaryModelHint", "The primary language model used for generating responses.")}>
              <ProviderModelSelect
                value={agent.llmPrimary}
                onChange={(v) => onChange(v === agent.llmFallback ? { llmPrimary: v, llmFallback: null } : { llmPrimary: v })}
                catalog={catalog}
                loaded={loaded}
                ariaLabel="Primary LLM model"
              />
            </ModelPickerCard>

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.primaryTag", "Primary")}
              rows
            >
              {primaryNote && <ModelNote title={primaryNote.title}>{primaryNote.body}</ModelNote>}

              <SliderField
                icon={Thermometer}
                hint={t("agentStudio.builder.tabs.llm.temperatureHint", "How random the replies are. Lower is steadier, higher is more varied.")}
                label={t("agentStudio.builder.tabs.llm.temperature", "Temperature")}
                value={agent.temperature}
                onChange={(v) => onChange({ temperature: v })}
                min={0}
                max={1}
                step={0.05}
              />
              <NumberField
                icon={Layers}
                label={t("agentStudio.builder.tabs.llm.maxTokens", "Max output tokens")}
                value={agent.maxTokens}
                onChange={(v) => onChange({ maxTokens: v })}
                min={64}
                max={4096}
                step={64}
                hint={t("agentStudio.builder.tabs.llm.maxTokensHint", "Maximum number of tokens to generate.")}
              />
            </Collapsible>
          </>
        }
        fallback={
          <>
            <ModelPickerCard icon={Shield} title={t("agentStudio.builder.tabs.llm.fallbackModel", "Fallback LLM Model")} description={t("agentStudio.builder.tabs.llm.fallbackModelHint", "Optional fallback model if the primary model fails.")}>
              <ProviderModelSelect
                value={agent.llmFallback}
                onChange={guard(agent.llmPrimary, "fallback", (v) => onChange({ llmFallback: v }))}
                catalog={catalog}
                loaded={loaded}
                excludeId={agent.llmPrimary}
                ariaLabel="Fallback LLM model"
              />
              {duplicated(agent.llmPrimary, agent.llmFallback) && (
                <DuplicateFallbackWarning
                  message={t(
                    "agentStudio.builder.tabs.llm.duplicateInline",
                    "The fallback is the same as the primary model. Pick a different one."
                  )}
                />
              )}
            </ModelPickerCard>

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.fallbackTag", "Fallback")}
              rows
            >
              {fallbackNote && <ModelNote title={fallbackNote.title}>{fallbackNote.body}</ModelNote>}

              <SliderField
                icon={Thermometer}
                hint={t("agentStudio.builder.tabs.llm.temperatureHint", "How random the replies are. Lower is steadier, higher is more varied.")}
                label={t("agentStudio.builder.tabs.llm.fallbackTemperature", "Temperature")}
                value={agent.llmFallbackTemperature}
                onChange={(v) => onChange({ llmFallbackTemperature: v })}
                min={0}
                max={1}
                step={0.05}
              />
              <NumberField
                icon={Layers}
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
            </Collapsible>
          </>
        }
      />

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
