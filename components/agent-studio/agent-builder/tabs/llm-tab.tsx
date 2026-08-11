"use client";

import { useState } from "react";
import { Cpu } from "lucide-react";
import { Field, Select, SliderField, TabPanel, SectionHeading } from "./shared";

export function LlmTab() {
  const [primary, setPrimary] = useState("Gemini 2.5 Flash");
  const [fallback, setFallback] = useState("GPT-4.1-mini");
  const [temperature, setTemperature] = useState(0.4);
  const [maxTokens, setMaxTokens] = useState(512);

  return (
    <TabPanel>
      <SectionHeading icon={Cpu}>LLM Configuration</SectionHeading>
      <Field label="Primary Model">
        <Select value={primary} onChange={setPrimary} options={["Gemini 2.5 Flash", "GPT-4.1-mini", "Claude Sonnet 5", "Claude Haiku 4.5"]} />
      </Field>
      <Field label="Fallback Model" hint="Used automatically if the primary model errors or times out mid-call.">
        <Select value={fallback} onChange={setFallback} options={["GPT-4.1-mini", "Gemini 2.5 Flash", "Claude Haiku 4.5"]} />
      </Field>
      <SliderField label="Temperature" value={temperature} onChange={setTemperature} min={0} max={1} step={0.05} />
      <SliderField label="Max Tokens" value={maxTokens} onChange={setMaxTokens} min={64} max={2048} step={64} />
    </TabPanel>
  );
}
