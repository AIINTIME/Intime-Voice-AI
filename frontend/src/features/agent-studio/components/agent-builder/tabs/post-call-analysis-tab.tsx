"use client";

import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { ExtractionsTab } from "./extractions-tab";

// "Post-Call Analysis" is the same real structured-output-schema feature as before
// (agent.extractionSchema), just renamed in the top-level nav to match the reference layout.
export function PostCallAnalysisTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return <ExtractionsTab agent={agent} onChange={onChange} />;
}
