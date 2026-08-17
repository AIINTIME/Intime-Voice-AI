"use client";

import type { AgentRecord } from "@/lib/api/agents";
import { EngineTab } from "./engine-tab";
import { CallTab } from "./call-tab";
import { RoutingTab } from "./routing-tab";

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
      {agent.type === "inbound" && <RoutingTab agentId={agent.id} />}
    </div>
  );
}
