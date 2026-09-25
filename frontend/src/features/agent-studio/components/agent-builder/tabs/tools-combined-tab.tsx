"use client";

import { ToolsKbTab } from "./tools-tab";
import { KnowledgeTab } from "./knowledge-tab";
import { McpServersSection } from "./mcp-servers-section";
import { TabPanel } from "./shared";
import type { AgentRecord } from "@/features/agent-studio/api/agents";

export function ToolsCombinedTab({
  agentId,
  agent,
  onChange,
}: {
  agentId: string;
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return (
    <div className="flex flex-col divide-y divide-ink/10 dark:divide-white/10">
      <ToolsKbTab agent={agent} onChange={onChange} />
      <TabPanel>
        <McpServersSection agent={agent} onChange={onChange} />
      </TabPanel>
      <KnowledgeTab agentId={agentId} agent={agent} onChange={onChange} />
    </div>
  );
}
