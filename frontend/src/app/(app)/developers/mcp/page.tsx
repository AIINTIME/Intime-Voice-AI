"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BarChart3, Boxes, KeyRound, Link2, Megaphone, Phone, RotateCw, ShieldAlert, Users } from "lucide-react";
import { DevelopersPageHeader, CodeBlock } from "@/features/developers/components/developers-shell";
import { DialogFooter, GlassDialog, Switch, glassButtonCls } from "@/features/telephony/components/telephony-ui";
import { avatarTone } from "@/features/calls/lib/tones";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import {
  mcpConfig,
  mcpToolGroups as initialToolGroups,
  mcpConnectedClients,
  fmtRelative,
  type MCPToolGroup,
} from "@/features/developers/data/developers";

// One icon + colour per tool group.
const groupVisuals: Record<string, { icon: typeof Phone; tile: string }> = {
  calls: { icon: Phone, tile: "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300" },
  contacts: { icon: Users, tile: "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success" },
  campaigns: { icon: Megaphone, tile: "bg-accent-violet-500/10 text-accent-violet-600 dark:text-accent-violet-300" },
  agents: { icon: BarChart3, tile: "bg-[#f59e0b]/[0.14] text-[#d97706] dark:text-[#fcd34d]" },
  compliance: { icon: ShieldAlert, tile: "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]" },
};

function clientInitials(label: string) {
  return label.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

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

  const clientCount = mcpConnectedClients.length;

  return (
    <>
      <DevelopersPageHeader
        icon={<Boxes size={24} />}
        title={t("developers.mcp.title", "MCP")}
        subtitle={t("developers.mcp.pageSubtitle", "Configure Model Context Protocol to connect InTime with external tools and data sources.")}
      />

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {/* ---- server banner ---- */}
        <section className="glass-card flex items-center gap-4 p-5">
          <span className="glass-tile flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-accent-blue-600 dark:text-accent-blue-300">
            <Boxes size={26} />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-[19px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("developers.mcp.serverBanner.title", "VoiceOps MCP Server")}</h3>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-muted dark:text-ink-dark-muted">
              {t("developers.mcp.serverBanner.descriptionPrefix", "This is VoiceOps")} <em>{t("developers.mcp.serverBanner.actingAs", "acting as")}</em>{" "}
              {t(
                "developers.mcp.serverBanner.descriptionMiddle",
                "an MCP server so tools like Claude Code and Antigravity can query live platform data directly. Not to be confused with"
              )}{" "}
              <Link href="/agent-studio/mcps" className="font-semibold text-accent-blue-600 hover:underline dark:text-accent-blue-300">
                {t("developers.mcp.serverBanner.agentStudioMcpsLink", "Agent Studio → MCPs")}
              </Link>
              {t("developers.mcp.serverBanner.descriptionSuffix", ", which is a registry of external MCP servers your agents call out to.")}
            </p>
          </div>
        </section>

        {/* ---- endpoint + token ---- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <section className="glass-card p-5">
            <p className="mb-2.5 text-[14px] font-semibold text-ink dark:text-ink-dark">{t("developers.mcp.serverEndpointLabel", "Server Endpoint")}</p>
            <CodeBlock value={mcpConfig.endpointUrl} icon={<Link2 size={17} />} className="py-3" />
            <p className="mt-2 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.serverEndpoint", "Server endpoint — paste this into your MCP client config")}</p>
          </section>

          <section className="glass-card p-5">
            <p className="mb-2.5 text-[14px] font-semibold text-ink dark:text-ink-dark">{t("developers.mcp.authToken", "Auth Token")}</p>
            <div className="flex items-center gap-3">
              <CodeBlock
                value={currentToken}
                masked={mcpConfig.authTokenMasked}
                revealed={tokenRevealed}
                onToggleReveal={() => setTokenRevealed((r) => !r)}
                icon={<KeyRound size={17} />}
                className="min-w-0 flex-1 py-3"
              />
              <button type="button" onClick={() => setRotateOpen(true)} className={cn(glassButtonCls, "shrink-0")}>
                <RotateCw size={15} /> {t("developers.mcp.rotateToken", "Rotate Token")}
              </button>
            </div>
          </section>
        </div>

        {/* ---- tool groups ---- */}
        <section className="glass-card p-5">
          <h3 className="font-display text-[19px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("developers.mcp.toolGroups", "Tool Groups")}</h3>
          <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.exposedToolGroups", "Select which platform data and actions the MCP server can access.")}</p>
          <div className="mt-4 overflow-hidden rounded-[16px] border border-white bg-white/45 dark:border-white/10 dark:bg-white/[0.03]">
            {toolGroups.map((g) => {
              const visual = groupVisuals[g.key] ?? groupVisuals.calls;
              const Icon = visual.icon;
              return (
                <div key={g.key} className="flex items-center gap-4 border-b border-accent-violet-500/[0.07] px-4 py-3.5 last:border-b-0 dark:border-white/[0.06]">
                  <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]", visual.tile)}>
                    <Icon size={22} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-bold text-ink dark:text-ink-dark">{g.label}</p>
                    <p className="text-[13px] text-ink-muted dark:text-ink-dark-muted">{g.description}</p>
                  </div>
                  <Switch checked={g.enabled} onChange={() => toggleGroup(g.key)} label={g.label} />
                </div>
              );
            })}
          </div>
        </section>

        {/* ---- connected clients ---- */}
        <section className="glass-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-[19px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("developers.mcp.connectedClients", "Connected Clients")}</h3>
            <div className="flex items-center gap-4 text-[13px]">
              <Link href="/evaluations/audit-logs" className="flex items-center gap-1 font-semibold text-accent-blue-600 hover:underline dark:text-accent-blue-300">
                {t("developers.mcp.fullTrailLink", "Full trail in Audit Logs")} <ArrowUpRight size={13} />
              </Link>
              <span className="flex items-center gap-2 text-ink-muted dark:text-ink-dark-muted">
                <span className="h-2 w-2 rounded-full bg-status-success" />
                {clientCount} {clientCount === 1 ? t("developers.mcp.clientConnected", "client connected") : t("developers.mcp.clientsConnected", "clients connected")}
              </span>
            </div>
          </div>

          {clientCount === 0 ? (
            <p className="py-8 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.table.empty", "No clients have connected yet.")}</p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
              {mcpConnectedClients.map((c) => (
                <div key={c.id} className="flex items-center gap-4 rounded-[16px] border border-white bg-white/55 p-4 dark:border-white/10 dark:bg-white/[0.04]">
                  <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-[14px] font-bold", avatarTone(c.clientLabel))}>{clientInitials(c.clientLabel)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-bold text-ink dark:text-ink-dark" title={c.clientLabel}>
                      {c.clientLabel}
                    </p>
                    <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
                      {t("developers.mcp.connected", "Connected")} {fmtRelative(c.lastConnectedAt)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-accent-blue-500/25 bg-accent-blue-500/10 px-3 py-1 text-[12px] font-semibold text-accent-blue-700 dark:text-accent-blue-300">
                    {c.toolCallsCount7d} {t("developers.mcp.toolCalls7d", "tool calls (7d)")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <GlassDialog
        open={rotateOpen}
        onClose={() => setRotateOpen(false)}
        icon={RotateCw}
        width="max-w-[480px]"
        title={t("developers.mcp.rotateModal.title", "Rotate MCP Token")}
        footer={<DialogFooter danger onCancel={() => setRotateOpen(false)} onConfirm={handleRotate} confirmLabel={t("developers.mcp.rotateToken", "Rotate Token")} />}
      >
        <p className="text-[14px] text-ink dark:text-ink-dark">
          {t("developers.mcp.rotateModal.warningPrefix", "The old token is invalidated immediately. All")} {clientCount}{" "}
          {t(
            "developers.mcp.rotateModal.warningSuffix",
            "currently-connected clients (Claude Code, Antigravity sessions) will fail on their next call until they're updated with the new token."
          )}
        </p>
      </GlassDialog>
    </>
  );
}
