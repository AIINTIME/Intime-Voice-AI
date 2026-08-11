"use client";

import { useState } from "react";
import { AudioWaveform } from "lucide-react";
import { SliderField, TabPanel, SectionHeading, Toggle } from "./shared";

export function EngineTab() {
  const [bargeIn, setBargeIn] = useState(65);
  const [endpointing, setEndpointing] = useState(700);
  const [echoCancellation, setEchoCancellation] = useState(true);

  return (
    <TabPanel>
      <SectionHeading icon={AudioWaveform}>VAD / Turn Detection</SectionHeading>
      <SliderField label="Barge-in Sensitivity" value={bargeIn} onChange={setBargeIn} min={0} max={100} unit="%" />
      <SliderField label="Endpointing Timeout" value={endpointing} onChange={setEndpointing} min={200} max={2000} step={50} unit="ms" />
      <Toggle
        label="Echo Cancellation"
        checked={echoCancellation}
        onChange={setEchoCancellation}
        description="Suppresses agent audio bleeding back into the caller's mic on speaker-phone calls."
      />
    </TabPanel>
  );
}
