"use client";

import { useState } from "react";
import { Plug, Loader2, Check, X } from "lucide-react";
import { Field, KeyValueRows, LabeledSelect, NumberField, RepeatableList, SectionHeading, SectionHint } from "./shared";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, McpServerConfig } from "@/features/agent-studio/api/agents";

/** Spoken by the agent immediately before a tool call, so the caller isn't left in silence
 *  while the request is in flight. Kept out of the system prompt on purpose. */
export const PRERUN_MESSAGE_OPTIONS = [
  { value: "", label: "None" },
  { value: "one_moment", label: "One moment…" },
  { value: "let_me_check", label: "Let me check that for you." },
  { value: "looking_that_up", label: "I'm looking that up now." },
  { value: "bear_with_me", label: "Bear with me a second." },
];

function newServer(index: number): McpServerConfig {
  return {
    name: `MCP Server ${index + 1}`,
    url: "",
    timeoutMs: 10000,
    headers: [],
    messageBeforeToolRuns: "",
    enabled: true,
  };
}

export function McpServersSection({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const servers = agent.mcpServers ?? [];
  const [testing, setTesting] = useState<number | null>(null);
  const [testResults, setTestResults] = useState<Record<number, "ok" | "fail">>({});

  async function testServer(index: number, server: McpServerConfig) {
    if (!server.url) return;
    setTesting(index);
    setTestResults((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
    try {
      // Reachability probe only — a real MCP handshake happens server-side during a call.
      // no-cors means we can't read the status, so any completed request counts as reachable.
      await fetch(server.url, { method: "HEAD", mode: "no-cors", signal: AbortSignal.timeout(server.timeoutMs) });
      setTestResults((prev) => ({ ...prev, [index]: "ok" }));
    } catch {
      setTestResults((prev) => ({ ...prev, [index]: "fail" }));
    } finally {
      setTesting(null);
    }
  }

  return (
    <>
      <SectionHeading icon={Plug}>{t("agentStudio.builder.tabs.tools.mcpTitle", "MCP Servers")}</SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.tools.mcpDescription",
          "Configure Model Context Protocol (MCP) servers to extend your agent with external tools and capabilities."
        )}
      </SectionHint>

      <RepeatableList<McpServerConfig>
        items={servers}
        onChange={(next) => onChange({ mcpServers: next })}
        makeNew={() => newServer(servers.length)}
        addLabel={t("agentStudio.builder.tabs.tools.addMcpServer", "Add MCP Server")}
        emptyIcon={Plug}
        emptyTitle={t("agentStudio.builder.tabs.tools.mcpEmptyTitle", "No MCP servers configured")}
        emptyBody={t(
          "agentStudio.builder.tabs.tools.mcpEmptyBody",
          "Add a server to give this agent tools hosted outside the platform."
        )}
        itemTitle={(server) => server.name || t("agentStudio.builder.tabs.tools.mcpServer", "MCP Server")}
        renderItem={(server, update, index) => (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("agentStudio.builder.tabs.tools.mcpName", "Name")}>
                <input
                  value={server.name}
                  onChange={(e) => update({ name: e.target.value })}
                  className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                />
              </Field>
              <NumberField
                label={t("agentStudio.builder.tabs.tools.mcpTimeout", "Timeout (ms)")}
                value={server.timeoutMs}
                onChange={(v) => update({ timeoutMs: v })}
                min={1000}
                step={1000}
              />
            </div>

            <Field label={t("agentStudio.builder.tabs.tools.mcpUrl", "URL")}>
              <div className="flex items-center gap-2">
                <input
                  value={server.url}
                  onChange={(e) => update({ url: e.target.value })}
                  placeholder="https://example.com/mcp/api/v1/sse"
                  className="flex-1 px-3.5 py-2.5 font-mono text-xs text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
                />
                <button
                  type="button"
                  onClick={() => testServer(index, server)}
                  disabled={!server.url || testing === index}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-violet-50 px-3 py-2 text-xs font-medium text-accent-violet-700 hover:brightness-95 disabled:opacity-50 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
                >
                  {testing === index ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : testResults[index] === "ok" ? (
                    <Check size={12} />
                  ) : testResults[index] === "fail" ? (
                    <X size={12} />
                  ) : null}
                  {t("agentStudio.builder.tabs.tools.test", "Test")}
                </button>
              </div>
              {testResults[index] === "fail" && (
                <p className="mt-1 text-xs text-status-danger-text dark:text-status-danger">
                  {t("agentStudio.builder.tabs.tools.testFailed", "Couldn't reach that URL from the browser. It may still work server-side.")}
                </p>
              )}
            </Field>

            <KeyValueRows
              label={t("agentStudio.builder.tabs.tools.httpHeaders", "HTTP Headers")}
              rows={server.headers}
              onChange={(rows) => update({ headers: rows })}
              emptyLabel={t("agentStudio.builder.tabs.tools.noHeaders", "No headers configured")}
              addLabel={t("agentStudio.builder.tabs.tools.addHeader", "Add Header")}
            />

            <Field
              label={t("agentStudio.builder.tabs.tools.messageBeforeToolRuns", "Message before tool runs")}
              hint={t(
                "agentStudio.builder.tabs.tools.mcpMessageHint",
                "Applies to all tools from this MCP server. Spoken before each tool call."
              )}
            >
              <LabeledSelect
                value={server.messageBeforeToolRuns}
                onChange={(v) => update({ messageBeforeToolRuns: v })}
                options={PRERUN_MESSAGE_OPTIONS}
              />
            </Field>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
              <input
                type="checkbox"
                checked={server.enabled}
                onChange={(e) => update({ enabled: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-accent-violet-500"
              />
              {t("agentStudio.builder.tabs.tools.mcpEnabled", "Enabled — expose this server's tools to the agent")}
            </label>
          </>
        )}
      />
    </>
  );
}
