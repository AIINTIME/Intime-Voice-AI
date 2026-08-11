"use client";

import { useState } from "react";
import { Wrench, Plug, FlaskConical, X } from "lucide-react";
import { tools, mcpConnections } from "@/lib/agent-studio-data";
import { TabPanel } from "./shared";
import { cn } from "@/lib/utils";

export function ToolsKbTab({ agentId }: { agentId: string }) {
  const [attachedTools, setAttachedTools] = useState<string[]>(
    tools.filter((t) => t.usedByAgentIds.includes(agentId)).map((t) => t.id)
  );
  const [attachedMcps, setAttachedMcps] = useState<string[]>(
    mcpConnections.filter((m) => m.usedByAgentIds.includes(agentId)).map((m) => m.id)
  );
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  function toggleTool(id: string) {
    setAttachedTools((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  function toggleMcp(id: string) {
    setAttachedMcps((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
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
        <h3 className="text-sm font-bold">Tools</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        {tools.map((t) => {
          const attached = attachedTools.includes(t.id);
          return (
            <button
              key={t.id}
              onClick={() => toggleTool(t.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                attached
                  ? "bg-accent-purple-500 text-white"
                  : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
              )}
            >
              {t.name}
            </button>
          );
        })}
      </div>

      {attachedTools.length > 0 && (
        <div className="flex flex-col gap-2">
          {attachedTools.map((id) => {
            const t = tools.find((x) => x.id === id)!;
            return (
              <div key={id} className="flex items-center justify-between rounded-xl bg-base px-4 py-2.5 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-ink dark:text-ink-dark">{t.name}</span>
                  <button onClick={() => toggleTool(id)} className="text-ink-muted hover:text-status-danger-text dark:text-ink-dark-muted">
                    <X size={13} />
                  </button>
                </div>
                <button
                  onClick={() => testInContext(id, t.name)}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-teal-50 px-2.5 py-1 text-[11px] font-medium text-accent-teal-700 hover:brightness-95 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
                >
                  <FlaskConical size={11} />
                  {testingId === id ? "Testing…" : "Test in context"}
                </button>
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

      <div className="mt-4 flex items-center gap-2 border-b border-accent-teal-200/50 pb-2 text-accent-teal-700 dark:border-accent-teal-500/20 dark:text-accent-teal-300">
        <Plug size={15} />
        <h3 className="text-sm font-bold">MCP Connections</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        {mcpConnections.map((m) => {
          const attached = attachedMcps.includes(m.id);
          return (
            <button
              key={m.id}
              onClick={() => toggleMcp(m.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                attached
                  ? "bg-accent-purple-500 text-white"
                  : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
              )}
            >
              {m.name}
            </button>
          );
        })}
      </div>
    </TabPanel>
  );
}
