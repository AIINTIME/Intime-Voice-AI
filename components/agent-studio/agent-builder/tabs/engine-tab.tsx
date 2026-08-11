"use client";

import { useState } from "react";
import { AudioWaveform } from "lucide-react";
import { SliderField, TabPanel, SectionHeading, Toggle } from "./shared";
import { useT } from "@/lib/i18n/language-provider";

export function EngineTab() {
  const t = useT();
  const [bargeIn, setBargeIn] = useState(65);
  const [endpointing, setEndpointing] = useState(700);
  const [echoCancellation, setEchoCancellation] = useState(true);

  return (
    <TabPanel>
      <SectionHeading icon={AudioWaveform}>{t("agentStudio.builder.tabs.engine.sectionTitle", "VAD / Turn Detection")}</SectionHeading>
      <SliderField label={t("agentStudio.builder.tabs.engine.bargeInSensitivity", "Barge-in Sensitivity")} value={bargeIn} onChange={setBargeIn} min={0} max={100} unit="%" />
      <SliderField label={t("agentStudio.builder.tabs.engine.endpointingTimeout", "Endpointing Timeout")} value={endpointing} onChange={setEndpointing} min={200} max={2000} step={50} unit="ms" />
      <Toggle
        label={t("agentStudio.builder.tabs.engine.echoCancellation", "Echo Cancellation")}
        checked={echoCancellation}
        onChange={setEchoCancellation}
        description={t(
          "agentStudio.builder.tabs.engine.echoCancellationHint",
          "Suppresses agent audio bleeding back into the caller's mic on speaker-phone calls."
        )}
      />
    </TabPanel>
  );
}
