"use client";

import { ToolsKbTab } from "./tools-tab";
import { KnowledgeTab } from "./knowledge-tab";

export function ToolsCombinedTab({ agentId }: { agentId: string }) {
  return (
    <div className="flex flex-col divide-y divide-ink/10 dark:divide-white/10">
      <ToolsKbTab agentId={agentId} />
      <KnowledgeTab agentId={agentId} />
    </div>
  );
}
