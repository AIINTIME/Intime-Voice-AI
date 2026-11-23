"use client";

import { useState } from "react";
import { AgentBuilder } from "@/features/agent-studio/components/agent-builder/agent-builder";
import { draftAgent } from "@/features/agent-studio/api/agents";

/** The builder over an in-memory draft — no row exists until the user's first edit autosaves it.
 *  A static `new` segment wins over the sibling `[id]` route, so no agent can be named "new". */
export default function NewAgentPage() {
  const [draft] = useState(draftAgent);

  return <AgentBuilder agent={draft} mode="create" />;
}
