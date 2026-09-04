"use client";

import { useState } from "react";
import { Plug, Eye, EyeOff, Wifi } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton, TealButton } from "@/features/agent-studio/components/agent-studio-shell";
import { MCPAuthPill } from "@/features/agent-studio/components/badges";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { mcpConnections, type MCPConnection } from "@/features/agent-studio/data/agent-studio";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

function maskUrl(url: string) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.hostname}/••••••••`;
  } catch {
    return "••••••••";
  }
}

export default function MCPsPage() {
  const t = useT();
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(mcpConnections[0]?.id ?? null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [testStatus, setTestStatus] = useState<Record<string, "idle" | "testing" | "done">>({});

  function testConnection(id: string) {
    setTestStatus((s) => ({ ...s, [id]: "testing" }));
    setTimeout(() => setTestStatus((s) => ({ ...s, [id]: "done" })), 900);
  }

  return (
    <>
      <AgentStudioPageHeader title={t("agentStudio.mcps.title", "MCPs")} />

      <ToolbarRow>
        <div className="ml-auto">
          <BlueButton onClick={() => setAddOpen(true)}>
            <Plug size={15} /> {t("agentStudio.mcps.addConnection", "Add MCP Connection")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        <div className="flex flex-col gap-4">
          {mcpConnections.map((mcp) => (
            <MCPCard
              key={mcp.id}
              mcp={mcp}
              expanded={expanded === mcp.id}
              onToggleExpand={() => setExpanded((e) => (e === mcp.id ? null : mcp.id))}
              revealed={!!revealed[mcp.id]}
              onToggleReveal={() => setRevealed((r) => ({ ...r, [mcp.id]: !r[mcp.id] }))}
              testState={testStatus[mcp.id] ?? "idle"}
              onTest={() => testConnection(mcp.id)}
            />
          ))}
        </div>
      </ContentRegion>

      <AddMCPModal open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}

function MCPCard({
  mcp,
  expanded,
  onToggleExpand,
  revealed,
  onToggleReveal,
  testState,
  onTest,
}: {
  mcp: MCPConnection;
  expanded: boolean;
  onToggleExpand: () => void;
  revealed: boolean;
  onToggleReveal: () => void;
  testState: "idle" | "testing" | "done";
  onTest: () => void;
}) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm backdrop-blur-lg transition-colors duration-200 dark:border-white/10 dark:bg-[#12141F]/80 dark:shadow-none dark:backdrop-blur-xl">
      <button onClick={onToggleExpand} className="flex w-full items-center justify-between p-5 text-left">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-purple-50 dark:border dark:border-accent-purple-400/20 dark:bg-accent-purple-500/[0.12]">
            <Plug size={20} className="text-accent-purple-600 dark:text-accent-purple-300" />
          </div>
          <div>
            <p className="font-display text-base font-bold text-ink dark:text-ink-dark">{mcp.name}</p>
            <p className="font-mono text-xs text-ink-muted dark:text-ink-dark-muted">
              {revealed ? mcp.endpointUrl : maskUrl(mcp.endpointUrl)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{mcp.exposedTools.length} {t("agentStudio.mcps.toolsExposed", "tools exposed")}</span>
          <MCPAuthPill status={mcp.authStatus} />
        </div>
      </button>

      {expanded && (
        <div className="flex flex-col gap-4 border-t border-ink/10 px-5 py-4 dark:border-white/[0.08]">
          <div className="flex items-center justify-between">
            <button
              onClick={onToggleReveal}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
            >
              {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
              {revealed ? t("agentStudio.mcps.hideFullUrl", "Hide full URL") : t("agentStudio.mcps.revealFullUrl", "Reveal full URL")}
            </button>
            <TealButton onClick={onTest} disabled={testState === "testing"}>
              <Wifi size={14} /> {testState === "testing" ? t("agentStudio.mcps.testing", "Testing…") : t("agentStudio.mcps.testConnection", "Test Connection")}
            </TealButton>
          </div>

          {testState === "done" && (
            <div className="rounded-xl border border-status-success/20 bg-status-success-bg px-4 py-2.5 text-sm text-status-success-text backdrop-blur-md dark:bg-status-success/15 dark:text-status-success">
              {t("agentStudio.mcps.connectionHealthy", "Connection healthy — handshake completed in 210ms.")}
            </div>
          )}

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.mcps.exposedTools", "Exposed Tools")}
            </p>
            <div className="flex flex-col gap-1.5">
              {mcp.exposedTools.map((tool) => (
                <div
                  key={tool.name}
                  className="flex items-center justify-between rounded-xl bg-base px-4 py-2.5 shadow-neu-pressed dark:border dark:border-white/[0.06] dark:bg-white/[0.03] dark:shadow-[inset_0_1px_3px_rgba(0,0,0,0.3)]"
                >
                  <div>
                    <p className="font-mono text-sm text-ink dark:text-ink-dark">{tool.name}</p>
                    <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{tool.description}</p>
                  </div>
                  <button className="text-xs font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-300">
                    {t("agentStudio.mcps.attachToAgent", "Attach to agent")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AddMCPModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("agentStudio.mcps.addModal.title", "Add MCP Connection")}
      subtitle={t("agentStudio.mcps.addModal.subtitle", "Connect an external MCP server as a tool source")}
      footer={
        <>
          <ToolbarButton variant="secondary" onClick={onClose}>
            {t("common.cancel", "Cancel")}
          </ToolbarButton>
          <BlueButton onClick={onClose}>{t("agentStudio.mcps.addModal.connect", "Connect")}</BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("agentStudio.mcps.addModal.connectionName", "Connection Name")}>
          <input
            placeholder={t("agentStudio.mcps.addModal.connectionNamePlaceholder", "e.g. HIT Admissions CRM MCP")}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </Field>
        <Field label={t("agentStudio.mcps.addModal.endpointUrl", "Endpoint URL")}>
          <input
            placeholder="https://mcp.example.com/v1/sse"
            className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </Field>
        <Field label={t("agentStudio.mcps.addModal.authMethod", "Auth Method")}>
          <select className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark">
            <option>{t("agentStudio.mcps.addModal.authMethods.bearerToken", "Bearer Token")}</option>
            <option>{t("agentStudio.mcps.addModal.authMethods.apiKeyHeader", "API Key Header")}</option>
            <option>{t("agentStudio.mcps.addModal.authMethods.oauth2", "OAuth 2.0")}</option>
            <option>{t("agentStudio.mcps.addModal.authMethods.none", "None")}</option>
          </select>
        </Field>
        <Field label={t("agentStudio.mcps.addModal.credential", "Credential")}>
          <input
            type="password"
            placeholder="••••••••••••••••"
            className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </Field>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className={cn("text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted")}>
        {label}
      </label>
      {children}
    </div>
  );
}
