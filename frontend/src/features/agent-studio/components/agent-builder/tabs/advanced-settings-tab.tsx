"use client";

import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { EngineTab } from "./engine-tab";
import { OutboundHoursSection } from "./outbound-hours";
import { TabPanel } from "./shared";

export function AdvancedSettingsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return (
    <div className="flex flex-col divide-y divide-ink/10 dark:divide-white/10">
      <EngineTab agent={agent} onChange={onChange} />
      <TabPanel>
        <OutboundHoursSection agent={agent} onChange={onChange} />
      </TabPanel>
    </div>
  );
}
