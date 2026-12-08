"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AgentStudioPageHeader } from "@/features/agent-studio/components/agent-studio-shell";
import { AgentListPanel } from "@/features/agent-studio/components/agents-workspace/agent-list-panel";
import { AgentsProvider } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { SaveStatus } from "@/features/agent-studio/components/agents-workspace/save-status";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** Agents section layout: the agent list on the left, the selected agent's builder on the right.
 *  On phones only one pane shows at a time: the list, or the builder once an agent (or "new") is open. */
export function AgentsWorkspace({ children }: { children: ReactNode }) {
  const t = useT();
  const hasOpenAgent = /^\/agent-studio\/agents\/[^/]+/.test(usePathname() ?? "");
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
        <div className="flex min-h-0 flex-1 gap-4 p-4 max-md:p-2.5">
          <AgentListPanel hiddenOnPhone={hasOpenAgent} />
          <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", !hasOpenAgent && "max-md:hidden")}>{children}</div>
        </div>
      </div>
    </AgentsProvider>
  );
}
