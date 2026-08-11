"use client";

import { useState } from "react";
import { Mic } from "lucide-react";
import { Field, Select, TabPanel, SectionHeading } from "./shared";
import { useT } from "@/lib/i18n/language-provider";

export function SttTab() {
  const t = useT();
  const [primary, setPrimary] = useState("Sarvam Saaras v3");
  const [fallback, setFallback] = useState("Google STT");
  const [language, setLanguage] = useState("English (India)");

  return (
    <TabPanel>
      <SectionHeading icon={Mic}>{t("agentStudio.builder.tabs.stt.sectionTitle", "Speech-to-Text")}</SectionHeading>
      <Field label={t("agentStudio.builder.tabs.stt.primaryProvider", "Primary Provider")}>
        <Select value={primary} onChange={setPrimary} options={["Sarvam Saaras v3", "Google STT", "Deepgram Nova-3"]} />
      </Field>
      <Field
        label={t("agentStudio.builder.tabs.stt.fallbackProvider", "Fallback Provider")}
        hint={t("agentStudio.builder.tabs.stt.fallbackProviderHint", "Switches automatically on primary-provider error or elevated latency.")}
      >
        <Select value={fallback} onChange={setFallback} options={["Google STT", "Sarvam Saaras v3", "Deepgram Nova-3"]} />
      </Field>
      <Field label={t("agentStudio.builder.tabs.stt.language", "Language")}>
        <Select value={language} onChange={setLanguage} options={["English (India)", "Hindi", "English (US)", "Hinglish (code-switched)"]} />
      </Field>
    </TabPanel>
  );
}
