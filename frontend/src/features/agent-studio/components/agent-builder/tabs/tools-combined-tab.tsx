"use client";

import { ToolsKbTab } from "./tools-tab";
import { KnowledgeTab } from "./knowledge-tab";
import { McpServersSection } from "./mcp-servers-section";
import type { AgentRecord } from "@/features/agent-studio/api/agents";

/** Tools tab. It fills the whole tab with the same 16px side gap as Basic Settings and Voice & Models. Wide enough, Tools and MCP Servers
 *  sit side by side and Knowledge Base Tools gets its own row below (its tool list beside Test Retrieval); narrower, everything stacks.
 *  The switch follows the panel's own width (see .tools-split in globals.css), so hiding the agents list matters. */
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
    <div className="tools-split flex w-full flex-col gap-6 px-4 pb-10 pt-[18px]">
      <div className="tools-grid">
        <section className="flex min-w-0 flex-col gap-5" aria-label="Tools">
          <ToolsKbTab agent={agent} onChange={onChange} />
        </section>
        <section className="flex min-w-0 flex-col gap-5" aria-label="MCP servers">
          <McpServersSection agent={agent} onChange={onChange} />
        </section>
      </div>
      <section className="flex min-w-0 flex-col gap-5 border-t border-ink/10 pt-6 dark:border-white/10" aria-label="Knowledge base tools">
        <KnowledgeTab agentId={agentId} agent={agent} onChange={onChange} />
      </section>
    </div>
  );
}
