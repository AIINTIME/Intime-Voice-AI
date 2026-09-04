"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, RotateCw, Server } from "lucide-react";
import {
  DevelopersPageHeader,
  ContentRegion,
  CodeBlock,
} from "@/features/developers/components/developers-shell";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/lib/i18n/language-provider";
import {
  mcpConfig,
  mcpToolGroups as initialToolGroups,
  mcpConnectedClients,
  fmtRelative,
  type MCPToolGroup,
} from "@/features/developers/data/developers";

export default function McpPage() {
  const t = useT();
  const [toolGroups, setToolGroups] = useState<MCPToolGroup[]>(initialToolGroups);
  const [tokenRevealed, setTokenRevealed] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [currentToken, setCurrentToken] = useState(mcpConfig.authTokenFull);

  const toggleGroup = (key: string) => {
    setToolGroups((prev) => prev.map((g) => (g.key === key ? { ...g, enabled: !g.enabled } : g)));
  };

  const handleRotate = () => {
    setCurrentToken(`vops_mcp_${Math.random().toString(36).slice(2, 22)}`);
    setTokenRevealed(false);
    setRotateOpen(false);
  };

  return (
    <>
      <DevelopersPageHeader title={t("developers.mcp.title", "MCP")} subtitle={t("developers.mcp.subtitle", "Developers")} />

      <ContentRegion className="px-6 py-5">
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-graphite/15 bg-graphite/[0.03] px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
          <Server size={16} className="mt-0.5 shrink-0 text-accent-cyan-600 dark:text-accent-cyan-400" />
          <div>
            <p className="text-sm font-semibold text-ink dark:text-ink-dark">{t("developers.mcp.serverBanner.title", "VoiceOps MCP Server")}</p>
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t("developers.mcp.serverBanner.descriptionPrefix", "This is VoiceOps")} <em>{t("developers.mcp.serverBanner.actingAs", "acting as")}</em>{" "}
              {t(
                "developers.mcp.serverBanner.descriptionMiddle",
                "an MCP server so tools like Claude Code and Antigravity can query live platform data directly. Not to be confused with"
              )}{" "}
              <Link href="/agent-studio/mcps" className="text-accent-cyan-700 hover:underline dark:text-accent-cyan-300">
                {t("developers.mcp.serverBanner.agentStudioMcpsLink", "Agent Studio → MCPs")}
              </Link>
              {t("developers.mcp.serverBanner.descriptionSuffix", ", which is a registry of external MCP servers your agents call out to.")}
            </p>
          </div>
        </div>

        <div className="flex max-w-2xl flex-col gap-6">
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
              {t("developers.mcp.serverEndpoint", "Server endpoint — paste this into your MCP client config")}
            </p>
            <CodeBlock value={mcpConfig.endpointUrl} />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.authToken", "Auth token")}</p>
            <div className="flex items-center gap-3">
              <CodeBlock
                value={currentToken}
                masked={mcpConfig.authTokenMasked}
                revealed={tokenRevealed}
                onToggleReveal={() => setTokenRevealed((r) => !r)}
                className="flex-1"
              />
              <button
                onClick={() => setRotateOpen(true)}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
              >
                <RotateCw size={13} /> {t("developers.mcp.rotateToken", "Rotate Token")}
              </button>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.exposedToolGroups", "Exposed tool groups")}</p>
            <div className="flex flex-col divide-y divide-ink/10 rounded-xl border border-ink/10 dark:divide-white/10 dark:border-white/10">
              {toolGroups.map((g) => (
                <div key={g.key} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-ink dark:text-ink-dark">{g.label}</p>
                    <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{g.description}</p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={g.enabled}
                    onClick={() => toggleGroup(g.key)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ease-soft ${
                      g.enabled ? "bg-accent-cyan-500" : "bg-ink/15 dark:bg-white/15"
                    }`}
                  >
                    <span
                      className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ease-soft ${
                        g.enabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.connectedClients", "Connected clients")}</p>
              <Link
                href="/evaluations/audit-logs"
                className="flex items-center gap-1 text-xs font-medium text-accent-cyan-700 hover:underline dark:text-accent-cyan-300"
              >
                {t("developers.mcp.fullTrailLink", "Full trail in Audit Logs")} <ArrowUpRight size={12} />
              </Link>
            </div>
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[50%]" />
                <col className="w-[25%]" />
                <col className="w-[25%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                  <th className="px-3 py-2.5 font-medium">{t("developers.mcp.table.clientLabel", "Client Label")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("developers.mcp.table.lastConnected", "Last Connected")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("developers.mcp.table.toolCalls7d", "Tool Calls (7d)")}</th>
                </tr>
              </thead>
              <tbody>
                {mcpConnectedClients.map((c) => (
                  <tr key={c.id} className="border-b border-ink/10 dark:border-white/10">
                    <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={c.clientLabel}>
                      {c.clientLabel}
                    </td>
                    <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                      {fmtRelative(c.lastConnectedAt)}
                    </td>
                    <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.toolCallsCount7d}</td>
                  </tr>
                ))}
                {mcpConnectedClients.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-8 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                      {t("developers.mcp.table.empty", "No clients have connected yet.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </ContentRegion>

      <Modal
        open={rotateOpen}
        onClose={() => setRotateOpen(false)}
        title={t("developers.mcp.rotateModal.title", "Rotate MCP Token")}
        width="max-w-md"
        footer={
          <>
            <button
              onClick={() => setRotateOpen(false)}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              onClick={handleRotate}
              className="rounded-xl bg-status-danger px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95 dark:shadow-none"
            >
              {t("developers.mcp.rotateToken", "Rotate Token")}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-status-danger-bg dark:bg-status-danger/15">
            <AlertTriangle size={15} className="text-status-danger-text dark:text-status-danger" />
          </div>
          <p className="text-sm text-ink dark:text-ink-dark">
            {t("developers.mcp.rotateModal.warningPrefix", "The old token is invalidated immediately. All")} {mcpConnectedClients.length}{" "}
            {t(
              "developers.mcp.rotateModal.warningSuffix",
              "currently-connected clients (Claude Code, Antigravity sessions) will fail on their next call until they're updated with the new token."
            )}
          </p>
        </div>
      </Modal>
    </>
  );
}
