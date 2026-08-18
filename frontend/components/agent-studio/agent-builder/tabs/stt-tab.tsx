"use client";

import { useEffect, useState } from "react";
import { Mic } from "lucide-react";
import { Field, ProviderSelect, Select, TabPanel, SectionHeading } from "./shared";
import { DuplicateFallbackWarning, FallbackConflictDialog, useFallbackGuard } from "./fallback-guard";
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
  const { conflict, guard, dismiss, labelFor, duplicated } = useFallbackGuard(providers);

  useEffect(() => {
    getProviderCatalog()
      .then((catalog) => setProviders(catalog.stt))
      .catch(() => setProviders([]));
  }, []);

  return (
    <TabPanel>
      <SectionHeading icon={Mic}>{t("agentStudio.builder.tabs.stt.sectionTitle", "Speech-to-Text")}</SectionHeading>
      <Field label={t("agentStudio.builder.tabs.stt.primaryProvider", "Primary Provider")}>
        <ProviderSelect
          value={agent.sttPrimary}
          onChange={guard(agent.sttFallback, "primary", (v) => onChange({ sttPrimary: v }))}
          options={providers}
        />
      </Field>
      <Field
        label={t("agentStudio.builder.tabs.stt.fallbackProvider", "Fallback Provider")}
        hint={t("agentStudio.builder.tabs.stt.fallbackProviderHint", "Switches automatically on primary-provider error or elevated latency.")}
      >
        <ProviderSelect
          value={agent.sttFallback}
          onChange={guard(agent.sttPrimary, "fallback", (v) => onChange({ sttFallback: v }))}
          options={providers}
        />
        {duplicated(agent.sttPrimary, agent.sttFallback) && (
          <DuplicateFallbackWarning
            message={t(
              "agentStudio.builder.tabs.stt.duplicateInline",
              "The fallback is the same as the primary provider. Pick a different one."
            )}
          />
        )}
      </Field>
      <Field label={t("agentStudio.builder.tabs.stt.language", "Language")}>
        <Select value={agent.sttLanguage ?? LANGUAGE_OPTIONS[0]} onChange={(v) => onChange({ sttLanguage: v })} options={LANGUAGE_OPTIONS} />
      </Field>

      <FallbackConflictDialog
        conflict={conflict}
        onClose={dismiss}
        label={conflict ? labelFor(conflict.id) : ""}
        title={t("agentStudio.builder.tabs.stt.duplicateTitle", "Pick a different provider")}
        body={
          conflict?.slot === "fallback"
            ? t(
                "agentStudio.builder.tabs.stt.duplicateFallbackBody",
                "is already set as the primary provider. A fallback only helps if it's a different provider — otherwise a failing transcription would just retry the same one. Please select a different fallback provider."
              )
            : t(
                "agentStudio.builder.tabs.stt.duplicatePrimaryBody",
                "is already set as the fallback provider. Please choose a different primary provider, or change the fallback first."
              )
        }
      />
    </TabPanel>
  );
}
