"use client";

import { useState } from "react";
import { Wrench, FlaskConical, X } from "lucide-react";
import { tools } from "@/features/agent-studio/data/agent-studio";
import { LabeledSelect, SectionHint, TabPanel } from "./shared";
import { PRERUN_MESSAGE_OPTIONS } from "./mcp-servers-section";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export function ToolsKbTab({ agentId }: { agentId: string }) {
  const t = useT();
  const [attachedTools, setAttachedTools] = useState<string[]>(
    tools.filter((tool) => tool.usedByAgentIds.includes(agentId)).map((tool) => tool.id)
  );
  // Per-tool pre-run announcement, keyed by tool id.
  const [preRunMessages, setPreRunMessages] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  function toggleTool(id: string) {
    setAttachedTools((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  function testInContext(id: string, name: string) {
    setTestingId(id);
    setTestResult(null);
    setTimeout(() => {
      setTestResult(`{"tool":"${name}","status":200,"latency_ms":312,"response":{"ok":true}}`);
      setTestingId(null);
    }, 900);
  }

  return (
    <TabPanel>
      <div className="flex items-center gap-2 border-b border-accent-teal-200/50 pb-2 text-accent-teal-700 dark:border-accent-teal-500/20 dark:text-accent-teal-300">
        <Wrench size={15} />
        <h3 className="text-sm font-bold">{t("agentStudio.builder.tabs.tools.toolsSectionTitle", "Tools")}</h3>
      </div>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.tools.toolsDescription",
          "Select the tools that this agent can use during conversations. Configure a message before each tool runs so you can keep those instructions out of the system prompt."
        )}
      </SectionHint>

      {tools.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-base px-6 py-10 text-center shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <Wrench className="text-ink-muted dark:text-ink-dark-muted" size={24} />
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.builder.tabs.tools.toolsEmpty",
              "No tools available. Create tools in the Tools section to enable them for your agents."
            )}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tools.map((tool) => {
          const attached = attachedTools.includes(tool.id);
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

      {attachedTools.length > 0 && (
        <div className="flex flex-col gap-2">
          {attachedTools.map((id) => {
            const tool = tools.find((x) => x.id === id)!;
            return (
              <div key={id} className="flex flex-col gap-2 rounded-xl bg-base px-4 py-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-ink dark:text-ink-dark">{tool.name}</span>
                    <button onClick={() => toggleTool(id)} className="text-ink-muted hover:text-status-danger-text dark:text-ink-dark-muted">
                      <X size={13} />
                    </button>
                  </div>
                  <button
                    onClick={() => testInContext(id, tool.name)}
                    className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-2.5 py-1 text-[11px] font-medium text-accent-teal-700 hover:brightness-95 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
                  >
                    <FlaskConical size={11} />
                    {testingId === id ? t("agentStudio.builder.tabs.tools.testing", "Testing…") : t("agentStudio.builder.tabs.tools.testInContext", "Test in context")}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="whitespace-nowrap text-[11px] text-ink-muted dark:text-ink-dark-muted">
                    {t("agentStudio.builder.tabs.tools.messageBeforeToolRuns", "Message before tool runs")}
                  </span>
                  <div className="flex-1">
                    <LabeledSelect
                      value={preRunMessages[id] ?? ""}
                      onChange={(v) => setPreRunMessages((p) => ({ ...p, [id]: v }))}
                      options={PRERUN_MESSAGE_OPTIONS}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {testResult && (
        <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-[#0F1220] px-4 py-3 font-mono text-xs text-accent-teal-300">
          {testResult}
        </pre>
      )}

    </TabPanel>
  );
}
