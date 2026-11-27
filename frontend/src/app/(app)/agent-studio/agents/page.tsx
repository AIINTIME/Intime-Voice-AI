"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot } from "lucide-react";
import { useAgents } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { useT } from "@/lib/i18n/language-provider";
import { PageLoader } from "@/components/ui/loader";
import { EditOnly } from "@/lib/auth/use-access";

/** No agent selected: open the first one, or invite the user to create one. */
export default function AgentsIndexPage() {
  const t = useT();
  const router = useRouter();
  const { agents, loading, error } = useAgents();

  useEffect(() => {
    if (!loading && agents.length > 0) router.replace(`/agent-studio/agents/${agents[0].id}`);
  }, [loading, agents, router]);

  if (loading || agents.length > 0) {
    return (
      <div className="glass-card flex min-h-0 flex-1 flex-col">
        <PageLoader label={t("common.loading", "Loading…")} />
      </div>
    );
  }
  if (error) return null;

  return (
    <div className="glass-card flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-center">
      <Bot className="text-ink-muted" size={30} />
      <p className="text-sm text-ink-muted">
        {t("agentStudio.agents.list.emptyState", "No agents match these filters.")}
      </p>
      <EditOnly sub="agent_studio.agents">
        <Link
          href="/agent-studio/agents/new"
          className="flex items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36)]"
        >
          <Bot size={15} />
          {t("agentStudio.agents.list.newAgent", "New Agent")}
        </Link>
      </EditOnly>
    </div>
  );
}
