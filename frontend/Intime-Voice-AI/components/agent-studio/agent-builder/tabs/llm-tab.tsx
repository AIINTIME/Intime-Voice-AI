"use client";

import { useEffect, useState } from "react";
import { Cpu } from "lucide-react";
import { Field, ProviderSelect, SliderField, TabPanel, SectionHeading } from "./shared";
import { getProviderCatalog, type ProviderInfo } from "@/lib/api/providers";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/lib/api/agents";

export function LlmTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);

  useEffect(() => {
    getProviderCatalog()
      .then((catalog) => setProviders(catalog.llm))
      .catch(() => setProviders([]));
  }, []);

  return (
    <TabPanel>
      <SectionHeading icon={Cpu}>{t("agentStudio.builder.tabs.llm.sectionTitle", "LLM Configuration")}</SectionHeading>
      <Field label={t("agentStudio.builder.tabs.llm.primaryModel", "Primary Model")}>
        <ProviderSelect value={agent.llmPrimary} onChange={(v) => onChange({ llmPrimary: v })} options={providers} />
      </Field>
      <Field
        label={t("agentStudio.builder.tabs.llm.fallbackModel", "Fallback Model")}
        hint={t("agentStudio.builder.tabs.llm.fallbackModelHint", "Used automatically if the primary model errors or times out mid-call.")}
      >
        <ProviderSelect value={agent.llmFallback} onChange={(v) => onChange({ llmFallback: v })} options={providers} />
      </Field>
      <SliderField
        label={t("agentStudio.builder.tabs.llm.temperature", "Temperature")}
        value={agent.temperature}
        onChange={(v) => onChange({ temperature: v })}
        min={0}
        max={1}
        step={0.05}
      />
      <SliderField
        label={t("agentStudio.builder.tabs.llm.maxTokens", "Max Tokens")}
        value={agent.maxTokens}
        onChange={(v) => onChange({ maxTokens: v })}
        min={64}
        max={2048}
        step={64}
      />
    </TabPanel>
  );
}
