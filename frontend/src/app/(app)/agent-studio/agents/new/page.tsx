"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AgentBuilder } from "@/features/agent-studio/components/agent-builder/agent-builder";
import { draftAgent } from "@/features/agent-studio/api/agents";
import { useAccess } from "@/lib/auth/use-access";
import { ACTION_CAP, AGENTS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { useT } from "@/lib/i18n/language-provider";

/** The builder over an in-memory draft — no row exists until the user's first edit autosaves it.
 *  A static `new` segment wins over the sibling `[id]` route, so no agent can be named "new". */
export default function NewAgentPage() {
  const t = useT();
  // Edit on the Agents sub-page, and the platform has not lowered New Agent to View for the company.
  const canEdit = useAccess().canEditItem(AGENTS_SUB, ACTION_CAP.newAgent);
  const [draft] = useState(draftAgent);

  if (!canEdit) {
    return (
      <div className="glass-card flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-display text-lg font-bold text-ink">
          {t("agentStudio.builder.viewOnly.title", "You have View access only")}
        </p>
        <p className="text-sm text-ink-muted">
          {t("agentStudio.builder.viewOnly.subtitle", "You cannot create agents.")}
        </p>
        <Link
          href="/agent-studio/agents"
          className="mt-2 flex items-center gap-1.5 text-sm font-medium text-accent-violet-600 hover:underline max-md:min-h-10"
        >
          <ArrowLeft size={14} /> {t("agentStudio.builder.notFound.backLink", "Back to Agents")}
        </Link>
      </div>
    );
  }

  return <AgentBuilder agent={draft} mode="create" />;
}
