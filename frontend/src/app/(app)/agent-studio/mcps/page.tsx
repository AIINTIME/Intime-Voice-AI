"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Boxes, Check, ChevronDown, Copy, Eye, EyeOff, KeyRound, Link2, Network, Plug, Search, Share2, Shield, ShieldCheck, ShieldOff, Wifi, Wrench, X } from "lucide-react";
import { AgentStudioPageHeader, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { Portal } from "@/components/ui/portal";
import { mcpConnections, type MCPAuthStatus, type MCPConnection } from "@/features/agent-studio/data/agent-studio";
import { tintStyles, type CategoryTint } from "@/features/agent-studio/data/categories";
import { Spinner } from "@/components/ui/loader";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

function maskUrl(url: string) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.hostname}/••••••••••`;
  } catch {
    return "••••••••";
  }
}

type StatusFilter = "all" | MCPAuthStatus;

const STATUS_META: Record<MCPAuthStatus, { label: string; key: string; dot: string; pill: string }> = {
  connected: {
    label: "Connected",
    key: "agentStudio.badges.connected",
    dot: "bg-status-success",
    pill: "bg-status-success-bg text-status-success-text dark:bg-status-success/[0.12] dark:text-status-success",
  },
  expired: {
    label: "Expired",
    key: "agentStudio.badges.expired",
    dot: "bg-[#f59e0b]",
    pill: "bg-[#f59e0b]/15 text-[#b45309] dark:bg-[#f59e0b]/15 dark:text-[#fcd34d]",
  },
  error: {
    label: "Error",
    key: "agentStudio.badges.error",
    dot: "bg-status-danger",
    pill: "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/[0.12] dark:text-status-danger",
  },
};

// Each server gets its own icon + pastel tile colour, in list order.
const SERVER_LOOKS: { icon: React.ElementType; tint: CategoryTint }[] = [
  { icon: Boxes, tint: "indigo" },
  { icon: Network, tint: "blue" },
  { icon: Plug, tint: "orange" },
  { icon: Share2, tint: "red" },
];

export default function MCPsPage() {
  const t = useT();
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(mcpConnections[0]?.id ?? null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<Record<string, "idle" | "testing" | "done">>({});
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");

  function testConnection(id: string) {
    setTestStatus((s) => ({ ...s, [id]: "testing" }));
    setTimeout(() => setTestStatus((s) => ({ ...s, [id]: "done" })), 900);
  }

  function copyUrl(mcp: MCPConnection) {
    navigator.clipboard?.writeText(mcp.endpointUrl).catch(() => {});
    setCopied(mcp.id);
    setTimeout(() => setCopied((c) => (c === mcp.id ? null : c)), 1500);
  }

  const counts = useMemo(() => {
    const c = { all: mcpConnections.length, connected: 0, expired: 0, error: 0 };
    mcpConnections.forEach((m) => {
      c[m.authStatus] += 1;
    });
    return c;
  }, []);

  const visible = mcpConnections.filter((m) => {
    if (filter !== "all" && m.authStatus !== filter) return false;
    const q = query.trim().toLowerCase();
    return !q || m.name.toLowerCase().includes(q) || m.endpointUrl.toLowerCase().includes(q);
  });

  const chips: { key: StatusFilter; label: string; dot?: string }[] = [
    { key: "all", label: t("agentStudio.mcps.filterAll", "All") },
    { key: "connected", label: t(STATUS_META.connected.key, "Connected"), dot: STATUS_META.connected.dot },
    { key: "expired", label: t(STATUS_META.expired.key, "Expired"), dot: STATUS_META.expired.dot },
    { key: "error", label: t(STATUS_META.error.key, "Error"), dot: STATUS_META.error.dot },
  ];

  return (
    <>
      <AgentStudioPageHeader
        title={t("agentStudio.header.mcps.title", "MCP Servers")}
        subtitle={t("agentStudio.header.mcps.subtitle", "Connect Model Context Protocol servers to give your agents access to external systems.")}
        icon={<Share2 size={24} />}
      />

      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-white/60 px-[22px] py-3.5 dark:border-white/[0.07]">
        <label className="glass-pill flex h-11 w-full max-w-[360px] items-center gap-2.5 rounded-2xl px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("agentStudio.mcps.searchPlaceholder", "Search MCP servers...")}
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.key)}
              className={cn(
                "flex h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[13.5px] transition-all duration-200 hover:-translate-y-px",
                filter === c.key
                  ? "border-accent-violet-500 bg-accent-violet-500/10 font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(37,99,235,0.16)] dark:text-accent-violet-300"
                  : "border-accent-violet-500/20 bg-white/60 text-ink hover:border-accent-violet-500/50 dark:border-white/10 dark:bg-white/5 dark:text-ink-dark-muted"
              )}
            >
              {c.dot && <span className={cn("h-2.5 w-2.5 rounded-full", c.dot)} />}
              {c.label} ({counts[c.key]})
            </button>
          ))}
        </div>

        <div className="ml-auto">
          <BlueButton onClick={() => setAddOpen(true)} className="h-11 !rounded-2xl !px-5">
            <Plug size={16} /> {t("agentStudio.mcps.addConnection", "Add MCP Connection")}
          </BlueButton>
        </div>
      </div>

      <ContentRegion className="p-[22px]">
        <div className="flex flex-col gap-4">
          {visible.length === 0 && (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 text-center">
              <Search className="text-ink-muted dark:text-ink-dark-muted" size={26} />
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.mcps.noMatch", "No MCP servers match these filters.")}</p>
            </div>
          )}
          {visible.map((mcp) => {
            const index = mcpConnections.findIndex((m) => m.id === mcp.id);
            return (
              <MCPCard
                key={mcp.id}
                mcp={mcp}
                look={SERVER_LOOKS[index % SERVER_LOOKS.length]}
                expanded={expanded === mcp.id}
                onToggleExpand={() => setExpanded((e) => (e === mcp.id ? null : mcp.id))}
                revealed={!!revealed[mcp.id]}
                onToggleReveal={() => setRevealed((r) => ({ ...r, [mcp.id]: !r[mcp.id] }))}
                copied={copied === mcp.id}
                onCopy={() => copyUrl(mcp)}
                testState={testStatus[mcp.id] ?? "idle"}
                onTest={() => testConnection(mcp.id)}
              />
            );
          })}
        </div>
      </ContentRegion>

      <AddMCPModal open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}

function MCPCard({
  mcp,
  look,
  expanded,
  onToggleExpand,
  revealed,
  onToggleReveal,
  copied,
  onCopy,
  testState,
  onTest,
}: {
  mcp: MCPConnection;
  look: { icon: React.ElementType; tint: CategoryTint };
  expanded: boolean;
  onToggleExpand: () => void;
  revealed: boolean;
  onToggleReveal: () => void;
  copied: boolean;
  onCopy: () => void;
  testState: "idle" | "testing" | "done";
  onTest: () => void;
}) {
  const t = useT();
  const Icon = look.icon;
  const meta = STATUS_META[mcp.authStatus];
  const toolCount = mcp.exposedTools.length;

  return (
    <div className="glass-card overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        className="flex cursor-pointer select-none flex-wrap items-center gap-4 p-4 pr-5 transition-colors hover:bg-white/30 dark:hover:bg-white/[0.03]"
      >
        <span className={cn("flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-white/10", tintStyles[look.tint].soft)}>
          <Icon size={26} strokeWidth={1.8} />
        </span>

        <div className="min-w-0 flex-1 basis-[220px]">
          <p className="truncate font-display text-[17px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark">{mcp.name}</p>
          <p className="mt-0.5 flex items-center gap-2 text-[13px] text-ink-muted dark:text-ink-dark-muted">
            <span className="truncate">{revealed ? mcp.endpointUrl : maskUrl(mcp.endpointUrl)}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopy();
              }}
              aria-label={t("agentStudio.mcps.copyUrl", "Copy URL")}
              title={t("agentStudio.mcps.copyUrl", "Copy URL")}
              className="shrink-0 rounded-md p-1 text-ink-muted transition-colors hover:bg-white/70 hover:text-accent-violet-600 dark:hover:bg-white/10"
            >
              {copied ? <Check size={14} className="text-status-success-text" /> : <Copy size={14} />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleReveal();
              }}
              aria-label={revealed ? t("agentStudio.mcps.hideFullUrl", "Hide full URL") : t("agentStudio.mcps.revealFullUrl", "Reveal full URL")}
              title={revealed ? t("agentStudio.mcps.hideFullUrl", "Hide full URL") : t("agentStudio.mcps.revealFullUrl", "Reveal full URL")}
              className="shrink-0 rounded-md p-1 text-ink-muted transition-colors hover:bg-white/70 hover:text-accent-violet-600 dark:hover:bg-white/10"
            >
              {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </p>
        </div>

        <span className={cn("flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold", meta.pill)}>
          <span className={cn("h-2 w-2 rounded-full", meta.dot)} />
          {t(meta.key, meta.label)}
        </span>

        <span className="hidden h-9 w-px bg-accent-violet-500/20 sm:block dark:bg-white/10" aria-hidden="true" />

        <span className="flex min-w-[78px] items-center gap-2 text-[14px] text-[#34507c] dark:text-ink-dark-muted">
          <Wrench size={18} />
          {toolCount} {toolCount === 1 ? t("agentStudio.mcps.tool", "tool") : t("agentStudio.mcps.tools", "tools")}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTest();
          }}
          disabled={testState === "testing"}
          className="flex h-11 items-center gap-2.5 rounded-[14px] border border-accent-violet-500/55 bg-white/70 px-5 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:bg-white disabled:opacity-60 dark:border-accent-violet-400/45 dark:bg-white/5 dark:text-accent-violet-300 dark:hover:bg-white/10"
        >
          {testState === "testing" ? <Spinner size={16} /> : <Wifi size={17} />}
          {testState === "testing" ? t("agentStudio.mcps.testing", "Testing…") : t("agentStudio.mcps.testConnection", "Test Connection")}
        </button>

        <span
          aria-hidden="true"
          className="flex h-11 w-11 items-center justify-center rounded-[13px] border border-white bg-white/70 text-[#34507c] shadow-[0_4px_12px_rgba(37,99,235,0.08)] dark:border-white/10 dark:bg-white/5 dark:text-ink-dark-muted dark:shadow-none"
        >
          <ChevronDown size={20} className={cn("transition-transform duration-300 ease-soft", expanded && "rotate-180")} />
        </span>
      </div>

      {testState === "done" && (
        <div className="mx-4 mb-4 rounded-xl border border-status-success/20 bg-status-success-bg px-4 py-2.5 text-sm text-status-success-text dark:bg-status-success/15 dark:text-status-success">
          {t("agentStudio.mcps.connectionHealthy", "Connection healthy — handshake completed in 210ms.")}
        </div>
      )}

      {/* grid-rows 0fr -> 1fr animates the height without measuring it */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-soft",
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
        aria-hidden={!expanded}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mx-4 mb-4 rounded-2xl border border-white bg-white/45 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
          <p className="mb-3 flex items-center gap-2.5 px-1 text-[14px] font-medium text-ink dark:text-ink-dark">
            <Network size={20} className="text-[#34507c] dark:text-ink-dark-muted" />
            {t("agentStudio.mcps.exposedTools", "Exposed Tools")} ({toolCount})
          </p>
          <div className="flex flex-col gap-2">
            {mcp.exposedTools.map((tool, i) => (
              <div
                key={tool.name}
                style={{ transitionDelay: expanded ? `${90 + i * 60}ms` : "0ms" }}
                className={cn(
                  "grid grid-cols-[minmax(160px,0.8fr)_1.6fr_auto] items-center gap-4 rounded-[14px] border border-white bg-white/70 px-4 py-3 shadow-[0_4px_12px_rgba(37,99,235,0.05)] transition-[opacity,transform] duration-300 ease-soft dark:border-white/10 dark:bg-white/[0.05] dark:shadow-none",
                  expanded ? "translate-y-0 opacity-100" : "-translate-y-1.5 opacity-0"
                )}
              >
                <p className="truncate font-mono text-[14px] font-bold text-ink dark:text-ink-dark">{tool.name}</p>
                <p className="truncate text-[13px] text-ink-muted dark:text-ink-dark-muted">{tool.description}</p>
                <button
                  type="button"
                  tabIndex={expanded ? 0 : -1}
                  aria-label={t("agentStudio.mcps.attachToAgent", "Attach to agent")}
                  title={t("agentStudio.mcps.attachToAgent", "Attach to agent")}
                  className="rounded-lg p-1 text-accent-violet-600 transition-colors hover:bg-accent-violet-500/10 dark:text-accent-violet-300"
                >
                  <ArrowUpRight size={18} />
                </button>
              </div>
            ))}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

const AUTH_METHODS = [
  { value: "bearer", key: "agentStudio.mcps.addModal.authMethods.bearerToken", label: "Bearer Token" },
  { value: "apiKey", key: "agentStudio.mcps.addModal.authMethods.apiKeyHeader", label: "API Key Header" },
  { value: "oauth", key: "agentStudio.mcps.addModal.authMethods.oauth2", label: "OAuth 2.0" },
  { value: "none", key: "agentStudio.mcps.addModal.authMethods.none", label: "None" },
] as const;

const fieldBase =
  "min-w-0 flex-1 bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-ink-muted/70 dark:text-ink-dark dark:placeholder:text-ink-dark-muted";

/** Input row with a leading icon chip — focus ring lights the whole row. */
function IconField({ icon: Icon, trailing, className, children }: { icon: React.ElementType; trailing?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-12 items-center overflow-hidden rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus-within:border-accent-violet-500 focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus-within:bg-white/10",
        className
      )}
    >
      <span className="flex h-full w-12 shrink-0 items-center justify-center border-r border-accent-violet-500/10 bg-accent-violet-500/[0.06] text-accent-violet-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-accent-violet-300">
        <Icon size={18} />
      </span>
      {children}
      {trailing}
    </div>
  );
}

function FormField({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[14px] font-semibold text-ink dark:text-ink-dark">
        {label}
        {required && <span className="ml-1 text-status-danger-text dark:text-status-danger">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{hint}</p>}
    </div>
  );
}

function AddMCPModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [auth, setAuth] = useState<(typeof AUTH_METHODS)[number]["value"]>("bearer");
  const [credential, setCredential] = useState("");
  const [showCredential, setShowCredential] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setUrl("");
    setAuth("bearer");
    setCredential("");
    setShowCredential(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const needsCredential = auth !== "none";
  const canConnect = name.trim() !== "" && url.trim() !== "" && (!needsCredential || credential.trim() !== "");
  const authIcon = auth === "none" ? ShieldOff : auth === "oauth" ? ShieldCheck : Shield;

  return (
    <Portal>
      {/* centred over the page content (to the right of the sidebar) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 sm:p-6 lg:pl-[272px]">
        <div className="absolute inset-0" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          className="relative flex max-h-[92vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[22px] border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95"
        >
          <div className="flex shrink-0 items-center gap-4 border-b border-accent-violet-500/10 px-6 py-4 dark:border-white/10">
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(145deg,#4f9bff,#2563eb)] text-white shadow-[0_12px_24px_rgba(37,99,235,0.32),inset_0_1px_0_rgba(255,255,255,0.5)]">
              <Plug size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[21px] font-bold tracking-[-0.02em] text-ink dark:text-ink-dark">
                {t("agentStudio.mcps.addModal.title", "Add MCP Connection")}
              </h2>
              <p className="text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.mcps.addModal.subtitle", "Connect an external MCP server as a tool source for your agents.")}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close", "Close")}
              className="flex h-9 w-9 items-center justify-center rounded-[11px] text-[#34507c] transition-colors hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
            >
              <X size={20} />
            </button>
          </div>

          <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            <FormField
              label={t("agentStudio.mcps.addModal.connectionName", "Connection Name")}
              required
              hint={t("agentStudio.mcps.addModal.nameHint", "Give a meaningful name to identify this MCP server.")}
            >
              <IconField icon={Boxes}>
                <input
                  name="mcp-connection-name"
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("agentStudio.mcps.addModal.connectionNamePlaceholder", "e.g. HIT Admissions CRM MCP")}
                  className={fieldBase}
                />
              </IconField>
            </FormField>

            <FormField
              label={t("agentStudio.mcps.addModal.endpointUrl", "Endpoint URL")}
              required
              hint={t("agentStudio.mcps.addModal.urlHint", "Enter the MCP server endpoint URL.")}
            >
              <IconField icon={Link2}>
                <input name="mcp-endpoint-url" autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://mcp.example.com/v1/sse" className={fieldBase} />
              </IconField>
            </FormField>

            <FormField label={t("agentStudio.mcps.addModal.authMethod", "Authentication")}>
              <div className="relative">
                <IconField icon={authIcon}>
                  <select
                    value={auth}
                    onChange={(e) => setAuth(e.target.value as typeof auth)}
                    className={cn(fieldBase, "h-full cursor-pointer appearance-none pr-10")}
                  >
                    {AUTH_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {t(m.key, m.label)}
                      </option>
                    ))}
                  </select>
                </IconField>
                <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted" />
              </div>
            </FormField>

            {needsCredential && (
              <FormField
                label={t("agentStudio.mcps.addModal.credential", "Credential")}
                required
                hint={t("agentStudio.mcps.addModal.credentialHint", "Enter your bearer token or API key.")}
              >
                <IconField
                  icon={KeyRound}
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowCredential((v) => !v)}
                      aria-label={showCredential ? t("agentStudio.mcps.hideCredential", "Hide credential") : t("agentStudio.mcps.showCredential", "Show credential")}
                      className="mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-violet-500/10 text-accent-violet-600 transition-colors hover:bg-accent-violet-500/20 dark:text-accent-violet-300"
                    >
                      {showCredential ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  }
                >
                  <input
                    type={showCredential ? "text" : "password"}
                    value={credential}
                    onChange={(e) => setCredential(e.target.value)}
                    placeholder={"\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022"}
                    name="mcp-credential"
                    autoComplete="new-password"
                    className={cn(fieldBase, "font-mono")}
                  />
                </IconField>
              </FormField>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-accent-violet-500/10 px-6 py-3.5 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-[14px] border border-white bg-white/80 px-6 text-[13.5px] font-semibold text-ink shadow-[0_4px_12px_rgba(37,99,235,0.08)] transition-colors hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-ink-dark dark:shadow-none dark:hover:bg-white/10"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={!canConnect}
              className="flex h-11 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-6 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(37,99,235,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(16,38,74,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
            >
              <Plug size={16} /> {t("agentStudio.mcps.addModal.connect", "Connect")}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
