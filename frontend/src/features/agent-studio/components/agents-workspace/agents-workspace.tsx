"use client";

import type { ReactNode } from "react";
import { AgentStudioPageHeader } from "@/features/agent-studio/components/agent-studio-shell";
import { AgentListPanel } from "@/features/agent-studio/components/agents-workspace/agent-list-panel";
import { AgentsProvider } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { SaveStatus } from "@/features/agent-studio/components/agents-workspace/save-status";
import { useT } from "@/lib/i18n/language-provider";

/** Agents section layout: the agent list on the left, the selected agent's builder on the right. */
export function AgentsWorkspace({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <AgentsProvider>
      <div className="flex min-h-0 flex-1 flex-col">
        <AgentStudioPageHeader
          title={t("agentStudio.header.agents.title", "Create AI Agent")}
          subtitle={t(
            "agentStudio.header.agents.subtitle",
            "Design, configure and deploy voice agents for any use case. Test in real time before launching."
          )}
          actions={<SaveStatus />}
        />
        <div className="flex min-h-0 flex-1 gap-4 p-4">
          <AgentListPanel />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        </div>
      </div>
    </AgentsProvider>
  );
}
