"use client";

import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { EngineTab } from "./engine-tab";
import { CallTab } from "./call-tab";
import { RoutingTab } from "./routing-tab";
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
      <CallTab agent={agent} onChange={onChange} />
      {/* Both sections render regardless of `agent.type`. The builder has no inbound/outbound
          switcher, so `type` is always the "inbound" default from draftAgent() — gating on it
          would leave Outbound Working Hours permanently unreachable. Each section is inert
          until used anyway: the working-hours window is behind its own off-by-default toggle,
          and inbound routing is read-only. */}
      <TabPanel>
        <OutboundHoursSection agent={agent} onChange={onChange} />
      </TabPanel>
      <RoutingTab agentId={agent.id} />
    </div>
  );
}
