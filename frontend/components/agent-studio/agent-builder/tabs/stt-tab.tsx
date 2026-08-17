"use client";

import { useEffect, useState } from "react";
import { Mic } from "lucide-react";
import { Field, ProviderSelect, Select, TabPanel, SectionHeading } from "./shared";
import { getProviderCatalog, type ProviderInfo } from "@/lib/api/providers";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/lib/api/agents";

const LANGUAGE_OPTIONS = ["English (India)", "Hindi", "English (US)", "Hinglish (code-switched)"];

export function SttTab({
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
      .then((catalog) => setProviders(catalog.stt))
      .catch(() => setProviders([]));
  }, []);

  return (
    <TabPanel>
      <SectionHeading icon={Mic}>{t("agentStudio.builder.tabs.stt.sectionTitle", "Speech-to-Text")}</SectionHeading>
      <Field label={t("agentStudio.builder.tabs.stt.primaryProvider", "Primary Provider")}>
        <ProviderSelect value={agent.sttPrimary} onChange={(v) => onChange({ sttPrimary: v })} options={providers} />
      </Field>
      <Field
        label={t("agentStudio.builder.tabs.stt.fallbackProvider", "Fallback Provider")}
        hint={t("agentStudio.builder.tabs.stt.fallbackProviderHint", "Switches automatically on primary-provider error or elevated latency.")}
      >
        <ProviderSelect value={agent.sttFallback} onChange={(v) => onChange({ sttFallback: v })} options={providers} />
      </Field>
      <Field label={t("agentStudio.builder.tabs.stt.language", "Language")}>
        <Select value={agent.sttLanguage ?? LANGUAGE_OPTIONS[0]} onChange={(v) => onChange({ sttLanguage: v })} options={LANGUAGE_OPTIONS} />
      </Field>
    </TabPanel>
  );
}
