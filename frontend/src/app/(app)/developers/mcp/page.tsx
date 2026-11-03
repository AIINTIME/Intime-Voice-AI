"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, BarChart3, Boxes, Check, KeyRound, Link2, Megaphone, Pencil, Phone, Plus, RotateCw, ShieldAlert, ShieldX, Tag, Users } from "lucide-react";
import { DevelopersPageHeader, CodeBlock } from "@/features/developers/components/developers-shell";
import { DialogFooter, FormField, GlassDialog, IconField, extractErrorDetail, fieldBase, glassButtonCls } from "@/features/telephony/components/telephony-ui";
import { headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { avatarTone } from "@/features/calls/lib/tones";
import { PageLoader } from "@/components/ui/loader";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { fmtRelative } from "@/features/developers/lib/format";
import {
  createMcpConnection,
  getMcpConfig,
  revokeMcpConnection,
  rotateMcpConnection,
  updateMcpConnection,
  type McpConfig,
  type McpConnection,
} from "@/features/developers/api/developers";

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
  const [config, setConfig] = useState<McpConfig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Create/edit dialog: null = closed, "new" = creating, otherwise the connection being edited. */
  const [editing, setEditing] = useState<McpConnection | "new" | null>(null);
  const [formName, setFormName] = useState("");
  const [formGroups, setFormGroups] = useState<string[]>([]);
  const [rotateTarget, setRotateTarget] = useState<McpConnection | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<McpConnection | null>(null);
  /** The token just created/rotated - kept only in memory so it can be shown (once) and copied. */
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null);

  const refresh = async () => setConfig(await getMcpConfig());

  useEffect(() => {
    let cancelled = false;
    getMcpConfig()
      .then((c) => {
        if (!cancelled) setConfig(c);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(extractErrorDetail(e) ?? "Couldn't load the MCP settings.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openNew = () => {
    setActionError(null);
    setFormName("");
    setFormGroups([]);
    setEditing("new");
  };
  const openEdit = (c: McpConnection) => {
    setActionError(null);
    setFormName(c.name);
    setFormGroups(c.groups);
    setEditing(c);
  };
  const toggleFormGroup = (key: string) => setFormGroups((g) => (g.includes(key) ? g.filter((k) => k !== key) : [...g, key]));

  /** Runs one mutation with shared busy/error handling; returns true on success. */
  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      await refresh();
      return true;
    } catch (e) {
      setActionError(extractErrorDetail(e) ?? fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    const target = editing;
    if (!target) return;
    const ok = await run(async () => {
      if (target === "new") {
        const res = await createMcpConnection({ name: formName.trim(), groups: formGroups });
        setFresh({ name: res.connection.name, token: res.token });
      } else {
        await updateMcpConnection(target.id, { name: formName.trim(), groups: formGroups });
      }
    }, t("developers.mcp.saveError", "Couldn't save the connection."));
    if (ok) setEditing(null);
  };

  const handleRotate = async () => {
    const target = rotateTarget;
    if (!target) return;
    const ok = await run(async () => {
      const res = await rotateMcpConnection(target.id);
      setFresh({ name: res.connection.name, token: res.token });
    }, t("developers.mcp.tokenError", "Couldn't create the token."));
    if (ok) setRotateTarget(null);
  };

  const handleRevoke = async () => {
    const target = revokeTarget;
    if (!target) return;
    const ok = await run(async () => {
      await revokeMcpConnection(target.id);
    }, t("developers.mcp.revokeError", "Couldn't revoke the connection."));
    if (ok) setRevokeTarget(null);
  };

  const clientCount = config?.clients.length ?? 0;
  const endpoint = config?.endpointUrl ?? "";
  const token = fresh?.token ?? "<your-mcp-token>";
  const claudeCommand = `claude mcp add --transport http voiceops ${endpoint} --header "Authorization: Bearer ${token}"`;
  const jsonConfig = JSON.stringify({ mcpServers: { voiceops: { type: "http", url: endpoint, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
  const groupLabel = (key: string) => config?.groups.find((g) => g.key === key)?.label ?? key;
  const active = config?.connections.filter((c) => c.status === "active") ?? [];
  const revoked = config?.connections.filter((c) => c.status === "revoked") ?? [];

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

        {loadError && (
          <p role="alert" className="glass-card px-5 py-4 text-sm text-status-danger-text dark:text-status-danger">
            {loadError}
          </p>
        )}
        {!config && !loadError && <PageLoader label={t("common.loading", "Loading…")} />}

        {config && (
          <>
            {actionError && (
              <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-[13px] text-status-danger-text dark:text-status-danger">
                {actionError}
              </p>
            )}

            {/* ---- the new token, shown exactly once ---- */}
            {fresh && (
              <section className="glass-card flex flex-col gap-4 border-[#f59e0b]/40 p-5">
                <div className="flex items-start gap-3">
                  <AlertTriangle size={18} className="mt-0.5 shrink-0 text-[#d97706] dark:text-[#fcd34d]" />
                  <p className="text-[13.5px] font-medium text-[#b45309] dark:text-[#fcd34d]">
                    {t("developers.mcp.newToken.warning", "Copy this token now — it's shown only once and can't be recovered. If you lose it, rotate it to get a new one.")}{" "}
                    <strong>({fresh.name})</strong>
                  </p>
                </div>
                <CodeBlock value={fresh.token} icon={<KeyRound size={17} />} className="py-3" />
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-ink-dark">{t("developers.mcp.connectClaude", "Connect Claude Code")}</p>
                  <CodeBlock value={claudeCommand} className="py-3" />
                </div>
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-ink-dark">{t("developers.mcp.connectOther", "Or add this to another MCP client's config")}</p>
                  <pre className="scrollbar-thin max-h-48 overflow-auto rounded-[12px] border border-white bg-white/70 p-3 font-mono text-[12px] text-ink dark:border-white/10 dark:bg-white/[0.05] dark:text-ink-dark">
                    {jsonConfig}
                  </pre>
                </div>
                <div>
                  <button type="button" onClick={() => setFresh(null)} className={cn(headerPrimaryButtonCls, "h-10 px-5 text-[13.5px]")}>
                    {t("developers.mcp.newToken.done", "I've copied it")}
                  </button>
                </div>
              </section>
            )}

            {/* ---- endpoint ---- */}
            <section className="glass-card p-5">
              <p className="mb-2.5 text-[14px] font-semibold text-ink dark:text-ink-dark">{t("developers.mcp.serverEndpointLabel", "Server Endpoint")}</p>
              <CodeBlock value={config.endpointUrl} icon={<Link2 size={17} />} className="py-3" />
              <p className="mt-2 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
                {t("developers.mcp.serverEndpoint", "Server endpoint — paste this into your MCP client config")}
                {!config.endpointUrl.startsWith("https://") && ` · ${t("developers.mcp.localOnly", "reachable only from this network until the backend has a public https address")}`}
              </p>
            </section>

            {/* ---- connections ---- */}
            <section className="glass-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-[19px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{t("developers.mcp.connections", "Connections")}</h3>
                  <p className="mt-0.5 text-[13px] text-ink-muted dark:text-ink-dark-muted">
                    {t(
                      "developers.mcp.connectionsHint",
                      "One connection per person or tool. Each has its own token and only the data groups you tick — enforced on the server, and changes apply on its next call."
                    )}
                  </p>
                </div>
                <button type="button" onClick={openNew} className={cn(headerPrimaryButtonCls, "h-10 px-5 text-[13.5px]")}>
                  <Plus size={16} /> {t("developers.mcp.newConnection", "New connection")}
                </button>
              </div>

              {active.length === 0 ? (
                <p className="py-8 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
                  {t("developers.mcp.noConnections", "No connections yet — MCP is closed to everyone. Create one to let a tool in.")}
                </p>
              ) : (
                <div className="mt-4 flex flex-col gap-3">
                  {active.map((c) => (
                    <ConnectionRow key={c.id} c={c} groupLabel={groupLabel} onEdit={() => openEdit(c)} onRotate={() => setRotateTarget(c)} onRevoke={() => setRevokeTarget(c)} />
                  ))}
                </div>
              )}

              {revoked.length > 0 && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-[13px] font-semibold text-status-danger-text dark:text-status-danger">
                    {t("developers.mcp.revokedConnections", "Revoked connections")} ({revoked.length}) —{" "}
                    <span className="font-normal text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.revokedHint", "can no longer connect; kept for the audit trail")}</span>
                  </summary>
                  <div className="mt-3 flex flex-col gap-3 opacity-70">
                    {revoked.map((c) => (
                      <ConnectionRow key={c.id} c={c} groupLabel={groupLabel} />
                    ))}
                  </div>
                </details>
              )}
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
                    <span className={cn("h-2 w-2 rounded-full", clientCount > 0 ? "bg-status-success" : "bg-ink-muted")} />
                    {clientCount} {clientCount === 1 ? t("developers.mcp.clientSeen", "client seen in the last 7 days") : t("developers.mcp.clientsSeen", "clients seen in the last 7 days")}
                  </span>
                </div>
              </div>

              {clientCount === 0 ? (
                <p className="py-8 text-center text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.table.empty", "No clients have used the MCP server yet.")}</p>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {config.clients.map((c) => (
                    <div key={c.label} className="flex items-center gap-4 rounded-[16px] border border-white bg-white/55 p-4 dark:border-white/10 dark:bg-white/[0.04]">
                      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-[14px] font-bold", avatarTone(c.label))}>{clientInitials(c.label)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px] font-bold text-ink dark:text-ink-dark" title={c.label}>
                          {c.label}
                        </p>
                        <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
                          {t("developers.mcp.lastActive", "Last active")} {fmtRelative(c.lastConnectedAt)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-accent-blue-500/25 bg-accent-blue-500/10 px-3 py-1 text-[12px] font-semibold text-accent-blue-700 dark:text-accent-blue-300">
                        {c.toolCalls7d} {t("developers.mcp.toolCalls7d", "tool calls (7d)")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <GlassDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        icon={editing === "new" ? Plus : Pencil}
        width="max-w-[560px]"
        title={editing === "new" ? t("developers.mcp.newConnection", "New connection") : t("developers.mcp.editConnection", "Edit connection")}
        footer={
          <DialogFooter
            onCancel={() => setEditing(null)}
            onConfirm={handleSave}
            saving={busy}
            disabled={!formName.trim()}
            confirmLabel={editing === "new" ? t("developers.mcp.createConnection", "Create connection") : t("common.save", "Save")}
          />
        }
      >
        <FormField label={t("developers.mcp.connectionName", "Name")} required>
          <IconField icon={Tag}>
            <input
              name="mcp-connection-name"
              autoComplete="off"
              maxLength={100}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder={t("developers.mcp.connectionNamePlaceholder", "e.g. Priya - Claude Code")}
              className={fieldBase}
            />
          </IconField>
        </FormField>
        <FormField label={t("developers.mcp.allowedGroups", "Data this connection may read")}>
          <div className="flex flex-col gap-2">
            {config?.groups.map((g) => {
              const on = formGroups.includes(g.key);
              const visual = groupVisuals[g.key] ?? groupVisuals.calls;
              const Icon = visual.icon;
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => toggleFormGroup(g.key)}
                  aria-pressed={on}
                  className={cn(
                    "flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left transition-colors",
                    on
                      ? "border-accent-violet-500/45 bg-accent-blue-500/10"
                      : "border-white bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                  )}
                >
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", on ? "border-transparent bg-gradient-accent text-white" : "border-accent-violet-500/30 bg-white/80 dark:bg-white/10")}>
                    {on && <Check size={13} strokeWidth={3} />}
                  </span>
                  <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px]", visual.tile)}>
                    <Icon size={17} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-bold text-ink dark:text-ink-dark">{g.label}</span>
                    <span className="block text-[12px] text-ink-muted dark:text-ink-dark-muted">{g.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12px] text-ink-muted dark:text-ink-dark-muted">{t("developers.mcp.noGroupsHint", "Nothing ticked = the connection can connect but read nothing.")}</p>
        </FormField>
        {actionError && (
          <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text dark:text-status-danger">
            {actionError}
          </p>
        )}
      </GlassDialog>

      <GlassDialog
        open={rotateTarget !== null}
        onClose={() => setRotateTarget(null)}
        icon={RotateCw}
        width="max-w-[480px]"
        title={t("developers.mcp.rotateModal.title", "Rotate token")}
        footer={<DialogFooter danger onCancel={() => setRotateTarget(null)} onConfirm={handleRotate} saving={busy} confirmLabel={t("developers.mcp.rotateToken", "Rotate token")} />}
      >
        <p className="text-[14px] text-ink dark:text-ink-dark">
          {t("developers.mcp.rotateModal.warningPrefix", "The old token is invalidated immediately.")} <strong>{rotateTarget?.name}</strong>{" "}
          {t("developers.mcp.rotateModal.warningSuffix", "will fail on its next call until its client is updated with the new token. Other connections are not affected.")}
        </p>
      </GlassDialog>

      <GlassDialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        icon={ShieldX}
        width="max-w-[480px]"
        title={t("developers.mcp.revokeModal.title", "Revoke connection")}
        footer={<DialogFooter danger onCancel={() => setRevokeTarget(null)} onConfirm={handleRevoke} saving={busy} confirmLabel={t("developers.mcp.revoke", "Revoke")} />}
      >
        <p className="text-[14px] text-ink dark:text-ink-dark">
          <strong>{revokeTarget?.name}</strong>{" "}
          {t("developers.mcp.revokeModal.body", "will be cut off immediately, even if it is connected right now. This cannot be undone - create a new connection to let it back in.")}
        </p>
      </GlassDialog>
    </>
  );
}

function ConnectionRow({
  c,
  groupLabel,
  onEdit,
  onRotate,
  onRevoke,
}: {
  c: McpConnection;
  groupLabel: (key: string) => string;
  onEdit?: () => void;
  onRotate?: () => void;
  onRevoke?: () => void;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-[16px] border border-white bg-white/55 p-4 dark:border-white/10 dark:bg-white/[0.04]">
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-[14px] font-bold", avatarTone(c.name))}>{clientInitials(c.name)}</span>
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-center gap-2 text-[14.5px] font-bold text-ink dark:text-ink-dark" title={c.name}>
          <span className="truncate">{c.name}</span>
          {c.status === "revoked" && (
            <span className="shrink-0 rounded-full border border-[#ef4444]/30 bg-[#ef4444]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-status-danger-text dark:text-status-danger">
              {t("developers.mcp.revokedBadge", "Revoked")}
            </span>
          )}
        </p>
        <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
          {c.status === "revoked" ? (
            <span className="line-through">
              <code className="font-mono">{c.tokenPrefix}················</code>
            </span>
          ) : (
            <code className="font-mono">{c.tokenPrefix}················</code>
          )}{" "}
          ·{" "}
          {c.status === "revoked"
            ? `${t("developers.mcp.tokenDisabled", "Token disabled")} ${c.revokedAt ? fmtRelative(c.revokedAt) : ""}`
            : c.lastUsedAt
              ? `${t("developers.mcp.lastUsed", "Last used")} ${fmtRelative(c.lastUsedAt)}`
              : t("developers.mcp.neverUsed", "Never used")}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {c.groups.length === 0 ? (
            <span className="rounded-full border border-[#f59e0b]/30 bg-[#f59e0b]/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#b45309] dark:text-[#fcd34d]">
              {t("developers.mcp.noAccess", "No data access")}
            </span>
          ) : (
            c.groups.map((g) => (
              <span
                key={g}
                className={cn(
                  "rounded-full border border-accent-blue-500/25 bg-accent-blue-500/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-blue-700 dark:text-accent-blue-300",
                  c.status === "revoked" && "line-through opacity-60"
                )}
              >
                {groupLabel(g)}
              </span>
            ))
          )}
        </div>
      </div>
      {c.status === "active" && (
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={onEdit} className={glassButtonCls}>
            <Pencil size={14} /> {t("developers.mcp.edit", "Edit")}
          </button>
          <button type="button" onClick={onRotate} className={glassButtonCls}>
            <RotateCw size={14} /> {t("developers.mcp.rotate", "Rotate")}
          </button>
          <button type="button" onClick={onRevoke} className={cn(glassButtonCls, "text-status-danger-text dark:text-status-danger")}>
            <ShieldX size={14} /> {t("developers.mcp.revoke", "Revoke")}
          </button>
        </div>
      )}
    </div>
  );
}
