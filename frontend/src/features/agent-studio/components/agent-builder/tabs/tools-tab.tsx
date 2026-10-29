"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Wrench, ExternalLink, X } from "lucide-react";
import { listTools, type ToolRecord } from "@/features/agent-studio/api/tools";
import { LabeledSelect, SectionHint, TabPanel } from "./shared";
import { PRERUN_MESSAGE_OPTIONS } from "./mcp-servers-section";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, ToolAttachment } from "@/features/agent-studio/api/agents";

export function ToolsKbTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [catalog, setCatalog] = useState<ToolRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const attachments = agent.toolConfigs ?? [];

  useEffect(() => {
    listTools()
      .then(setCatalog)
      .catch(() => setCatalog([]))
      .finally(() => setLoaded(true));
  }, []);

  function toggleTool(toolId: string) {
    const attached = attachments.some((a) => a.toolId === toolId);
    onChange({
      toolConfigs: attached
        ? attachments.filter((a) => a.toolId !== toolId)
        : [...attachments, { toolId, messageBeforeToolRuns: "", enabled: true }],
    });
  }

  function updateAttachment(toolId: string, patch: Partial<ToolAttachment>) {
    onChange({ toolConfigs: attachments.map((a) => (a.toolId === toolId ? { ...a, ...patch } : a)) });
  }

  return (
    <TabPanel>
      <div className="flex items-center justify-between gap-2 border-b border-accent-violet-200/50 pb-2 text-accent-violet-700 dark:border-accent-violet-500/20 dark:text-accent-violet-300">
        <div className="flex items-center gap-2">
          <Wrench size={15} />
          <h3 className="text-sm font-bold">{t("agentStudio.builder.tabs.tools.toolsSectionTitle", "Tools")}</h3>
        </div>
        <Link
          href="/agent-studio/tools"
          className="flex items-center gap-1 text-[11px] font-medium hover:underline"
        >
          {t("agentStudio.builder.tabs.tools.manageTools", "Manage tools")}
          <ExternalLink size={11} />
        </Link>
      </div>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.tools.toolsDescription",
          "Select the tools that this agent can use during conversations. Configure a message before each tool runs so you can keep those instructions out of the system prompt."
        )}
      </SectionHint>

      {loaded && catalog.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center rounded-[18px] border border-white bg-white/50 shadow-[inset_0_2px_8px_rgba(37,99,235,0.05)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <Wrench className="text-ink-muted dark:text-ink-dark-muted" size={24} />
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.builder.tabs.tools.toolsEmpty",
              "No tools available. Create tools on the Tools page to enable them for your agents."
            )}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {catalog.map((tool) => {
          const attached = attachments.some((a) => a.toolId === tool.id);
          return (
            <button
              key={tool.id}
              onClick={() => toggleTool(tool.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                attached
                  ? "bg-accent-blue-500 text-white"
                  : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
              )}
            >
              {tool.name}
            </button>
          );
        })}
      </div>

      {attachments.length > 0 && (
        <div className="flex flex-col gap-2">
          {attachments.map((attachment) => {
            const tool = catalog.find((x) => x.id === attachment.toolId);
            return (
              <div
                key={attachment.toolId}
                className="flex flex-col gap-2 px-4 py-3 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-ink dark:text-ink-dark">
                      {tool?.name ?? t("agentStudio.builder.tabs.tools.unknownTool", "Deleted tool")}
                    </span>
                    <button
                      onClick={() => toggleTool(attachment.toolId)}
                      className="text-ink-muted hover:text-status-danger-text dark:text-ink-dark-muted"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  {tool && (
                    <span className="rounded-lg bg-ink/5 px-2 py-1 font-mono text-[10px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
                      {tool.httpMethod}
                    </span>
                  )}
                </div>
                {tool?.description && (
                  <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{tool.description}</p>
                )}
                <div className="flex items-center gap-2">
                  <span className="whitespace-nowrap text-[11px] text-ink-muted dark:text-ink-dark-muted">
                    {t("agentStudio.builder.tabs.tools.messageBeforeToolRuns", "Message before tool runs")}
                  </span>
                  <div className="flex-1">
                    <LabeledSelect
                      value={attachment.messageBeforeToolRuns}
                      onChange={(v) => updateAttachment(attachment.toolId, { messageBeforeToolRuns: v })}
                      options={PRERUN_MESSAGE_OPTIONS}
                    />
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                  <input
                    type="checkbox"
                    checked={attachment.enabled}
                    onChange={(e) => updateAttachment(attachment.toolId, { enabled: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-accent-violet-500"
                  />
                  {t("agentStudio.builder.tabs.tools.toolEnabled", "Enabled — the agent may call this tool")}
                </label>
              </div>
            );
          })}
        </div>
      )}
    </TabPanel>
  );
}
