import { notFound } from "next/navigation";
import { AgentStudioPageHeader } from "@/components/agent-studio/agent-studio-shell";
import { AgentBuilder } from "@/components/agent-studio/agent-builder/agent-builder";
import { agents } from "@/lib/agent-studio-data";

export default async function AgentBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const agent = agents.find((a) => a.id === id);
  if (!agent) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AgentStudioPageHeader title={agent.name} subtitle={`Agent Studio · ${agent.client}`} />
      <AgentBuilder agent={agent} />
    </div>
  );
}
