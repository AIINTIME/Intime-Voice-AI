"use client";

import { useState } from "react";
import { AgentStudioPageHeader } from "@/features/agent-studio/components/agent-studio-shell";
import { AgentBuilder } from "@/features/agent-studio/components/agent-builder/agent-builder";
import { draftAgent } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

/** The builder over an in-memory draft — no row exists until the user clicks Create Agent.
 *  A static `new` segment wins over the sibling `[id]` route, so no agent can be named "new". */
export default function NewAgentPage() {
  const t = useT();
  const [draft] = useState(draftAgent);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AgentStudioPageHeader
        title={t("agentStudio.builder.newAgent.title", "New Agent")}
        subtitle={t("agentStudio.builder.newAgent.subtitle", "Agent Studio · unsaved draft")}
      />
      <AgentBuilder agent={draft} mode="create" />
    </div>
  );
}
