"use client";

import { useEffect, useState } from "react";
import { Cpu } from "lucide-react";
import {
  Collapsible,
  Field,
  ModelNote,
  NumberField,
  ProviderSelect,
  RadioGroup,
  SectionHeading,
  SliderField,
  TabPanel,
  ModelPair,
} from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
import { PROVIDER_NOTES } from "./provider-notes";
import { getProviderCatalog, type ProviderInfo } from "@/features/agent-studio/api/providers";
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

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.primaryTag", "Primary")}
            >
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
            </Collapsible>
          </>
        }
        fallback={
          <>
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

            <Collapsible
              label={t("agentStudio.builder.tabs.advancedConfiguration", "Advanced Configuration")}
              tag={t("agentStudio.builder.tabs.fallbackTag", "Fallback")}
            >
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
            </Collapsible>
          </>
        }
      />

      <Field
        label={t("agentStudio.builder.tabs.llm.routing", "Blended routing")}
        hint={t(
          "agentStudio.builder.tabs.llm.routingHint",
          "Send simple turns to the lighter model of the same family to cut cost and delay. Greetings and thank-yous get a ready reply with no model. Hard turns, tool use and unclear turns always use the primary model."
        )}
      >
        <RadioGroup
          value={agent.llmRoutingMode ?? "off"}
          onChange={(v) => onChange({ llmRoutingMode: v })}
          options={[
            {
              value: "off",
              label: t("agentStudio.builder.tabs.llm.routingOff", "Off"),
              description: t("agentStudio.builder.tabs.llm.routingOffHint", "The primary model answers every turn."),
            },
            {
              value: "shadow",
              label: t("agentStudio.builder.tabs.llm.routingShadow", "Shadow (recommended first)"),
              description: t(
                "agentStudio.builder.tabs.llm.routingShadowHint",
                "Only records which model each turn would use. Callers notice no change."
              ),
            },
            {
              value: "on",
              label: t("agentStudio.builder.tabs.llm.routingOn", "On"),
              description: t(
                "agentStudio.builder.tabs.llm.routingOnHint",
                "Uses the lighter model for simple turns. Review Shadow results first."
              ),
            },
          ]}
        />
      </Field>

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
