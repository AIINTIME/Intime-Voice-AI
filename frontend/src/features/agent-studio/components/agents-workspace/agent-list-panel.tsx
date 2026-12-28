"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { EllipsisVertical, PhoneIncoming, PhoneOutgoing, Plus, Search, Trash2 } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { useAgents } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { deleteAgent as deleteAgentApi, getAgentLimits, type AgentLimits, type AgentRecord, type AgentStatus } from "@/features/agent-studio/api/agents";
import { AgentRecycleBin } from "@/features/agent-studio/components/agents-workspace/agent-recycle-bin";
import { agentCategories, findCategory, tintStyles } from "@mock/agent-studio/categories";
import { FormSelect } from "@/components/ui/form-select";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/ui/loader";
import { EditOnly, ItemGate, VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { ACTION_CAP, AGENTS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { DialogFooter, GlassDialog } from "@/features/telephony/components/telephony-ui";
import { RecycleBinNotice } from "@/features/settings/components/recycle-bin/recycle-bin-notice";

type StatusFilter = "all" | AgentStatus;


/** The bin, drawn here so that its lid can swing open while the button is hovered or has keyboard focus. */
function BinIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="overflow-visible" aria-hidden="true">
      <g className="origin-[3px_6px] transition-transform duration-300 ease-out group-hover:-rotate-[28deg] group-focus-visible:-rotate-[28deg] motion-reduce:transition-none">
        <path d="M3 6h18" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
      </g>
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function RowMenu({ agent, onDelete }: { agent: AgentRecord; onDelete: () => void }) {
  const t = useT();
  const { canEditItem } = useAccess();
  const canDelete = canEditItem(AGENTS_SUB, ACTION_CAP.deleteAgent);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const itemCls =
    "flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600 max-md:min-h-10";

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        aria-label={`More options for ${agent.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-[30px] w-[30px] items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/70 max-md:h-10 max-md:w-10"
      >
        <EllipsisVertical size={16} />
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 top-full z-30 mt-1.5 min-w-[170px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl"
        >
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className={cn(itemCls, "text-status-danger-text hover:!bg-status-danger-bg hover:!text-status-danger-text", !canDelete && "cursor-not-allowed opacity-50")}
              disabled={!canDelete}
              title={canDelete ? undefined : VIEW_ONLY_TIP}
              onClick={() => {
                if (!canDelete) return;
                setOpen(false);
                onDelete();
              }}
            >
              <Trash2 size={14} />
              {t("agentStudio.agents.list.rowActions.delete", "Delete agent")}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

/** `hiddenOnPhone`: on phones the list steps aside while an agent is open (one pane at a time). */
export function AgentListPanel({ hiddenOnPhone = false }: { hiddenOnPhone?: boolean }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { agents, loading, error, refresh, removeAgent, listCollapsed: collapsed } = useAgents();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [showBin, setShowBin] = useState(false);
  const [limits, setLimits] = useState<AgentLimits | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AgentRecord | null>(null);

  // "3 of 10 agents": the company's agent limit, all its users together. Read again whenever the list changes (create, delete, restore).
  useEffect(() => {
    let cancelled = false;
    getAgentLimits()
      .then((res) => !cancelled && setLimits(res))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [agents.length]);

  const selectedId = useMemo(() => {
    const m = pathname?.match(/^\/agent-studio\/agents\/([^/]+)/);
    return m && m[1] !== "new" ? m[1] : null;
  }, [pathname]);

  const counts = useMemo(() => {
    const c = { all: agents.length, active: 0, draft: 0, paused: 0 };
    agents.forEach((a) => {
      c[a.status] += 1;
    });
    return c;
  }, [agents]);

  // The preset categories, then any a person typed under "Other" on one of these agents.
  const categoryOptions = [
    { value: "all", label: t("agentStudio.agents.list.allCategories", "All Categories") },
    ...agentCategories.map((c) => ({ value: c.label, label: c.label, icon: <c.icon size={14} /> })),
    ...[...new Set(agents.map((a) => a.industry?.trim()).filter((name): name is string => Boolean(name) && !findCategory(name as string)))]
      .sort()
      .map((name) => ({ value: name, label: name })),
  ];

  const visible = agents.filter((a) => {
    if (filter !== "all" && a.status !== filter) return false;
    if (category !== "all" && a.industry?.trim().toLowerCase() !== category.toLowerCase()) return false;
    const q = query.trim().toLowerCase();
    return !q || a.name.toLowerCase().includes(q) || (a.client ?? "").toLowerCase().includes(q) || (a.industry ?? "").toLowerCase().includes(q);
  });

  const filters: { key: StatusFilter; label: string }[] = [
    { key: "all", label: t("agentStudio.agents.list.filterAll", "All") },
    { key: "active", label: t("agentStudio.agents.list.status.active", "Active") },
    { key: "draft", label: t("agentStudio.agents.list.status.draft", "Draft") },
    { key: "paused", label: t("agentStudio.agents.list.statusLabel.paused", "Inactive") },
  ];

  const remove = (agent: AgentRecord) => {
    setDeleteTarget(null);
    removeAgent(agent.id);
    deleteAgentApi(agent.id).catch(() => refresh());
    if (agent.id === selectedId) router.replace("/agent-studio/agents");
  };

  return (
    <aside
      id="agents-list-panel"
      aria-label={t("agentStudio.agents.list.panelTitle", "All Agents")}
      className={cn(
        "glass-card flex shrink-0 flex-col overflow-hidden transition-[width,padding,margin,opacity,visibility] duration-300 ease-out motion-reduce:transition-none",
        // Phones: the list is full width and never collapsed (the hide toggle is a tablet and desktop control).
        "max-md:w-full max-md:px-3.5 max-md:pb-3.5 max-md:pt-[18px]",
        hiddenOnPhone && "max-md:hidden",
        // Collapsed: no width, no gap left behind, and out of the tab order. It stays mounted, so the search, filters and scroll position survive.
        collapsed
          ? "md:invisible md:-mr-4 md:w-0 md:border-0 md:p-0 md:opacity-0"
          : "md:w-[300px] md:px-3.5 md:pb-3.5 md:pt-[18px] lg:w-[348px]"
      )}
    >
      {/* Fixed width, so the contents slide out of view instead of re-wrapping while the panel narrows. */}
      <div className="flex min-h-0 w-full flex-1 flex-col gap-3 md:w-[270px] lg:w-[318px]">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 className="text-[17px] font-bold tracking-[-0.015em] text-ink">
              {showBin ? t("agentStudio.agents.bin.title", "Recycle bin") : t("agentStudio.agents.list.panelTitle", "All Agents")}
            </h2>
            {limits?.enforced && limits.maxAgents !== null && (
              <small className={cn("text-[11.5px]", limits.agentsUsed >= limits.maxAgents ? "font-semibold text-status-danger-text" : "text-ink-muted")}>
                {limits.agentsUsed} {t("agentStudio.agents.list.limitOf", "of")} {limits.maxAgents} {t("agentStudio.agents.list.limitAgents", "agents")}
              </small>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowBin((v) => !v)}
            aria-pressed={showBin}
            aria-label={t("agentStudio.agents.bin.title", "Recycle bin")}
            title={t("agentStudio.agents.bin.title", "Recycle bin")}
            className={cn(
              "group ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border text-[#dc2626] transition-colors max-md:h-11 max-md:w-11",
              showBin ? "border-[#dc2626] bg-[#dc2626]/10" : "border-[#dc2626]/60 bg-white/60 hover:border-[#dc2626] hover:bg-[#dc2626]/5"
            )}
          >
            <BinIcon />
          </button>
          <ItemGate sub={AGENTS_SUB} item={ACTION_CAP.newAgent}>
            <Link
              href="/agent-studio/agents/new"
              aria-label={t("agentStudio.agents.list.newAgent", "New Agent")}
              title={t("agentStudio.agents.list.newAgent", "New Agent")}
              className="flex h-9 w-9 items-center justify-center rounded-[11px] border border-white/35 bg-gradient-accent text-white max-md:h-11 max-md:w-auto max-md:gap-1.5 max-md:px-4 max-md:text-[13.5px] max-md:font-semibold shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all hover:-translate-y-px hover:brightness-105 active:scale-95"
            >
              <Plus size={18} />
              <span className="md:hidden">{t("agentStudio.agents.list.newAgent", "New Agent")}</span>
            </Link>
          </ItemGate>
        </div>

        {showBin && <AgentRecycleBin onClose={() => setShowBin(false)} />}

        {!showBin && (
        <>
        <label className="glass-pill flex h-[42px] items-center gap-2.5 rounded-2xl px-3 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("agentStudio.agents.list.searchAgents", "Search agents...")}
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
          />
        </label>

        <div className="flex flex-nowrap justify-between gap-[5px] max-md:flex-wrap max-md:gap-2">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={cn(
                // The font would draw "(1)" as a small circled digit; ligatures off keeps it the same size as "(0)".
                "[font-feature-settings:'liga'_0,'calt'_0] [font-variant-ligatures:none] flex-none whitespace-nowrap rounded-full border px-[9px] py-[5px] text-xs transition-all duration-200 hover:-translate-y-px max-md:min-h-10 max-md:px-3.5",
                filter === f.key
                  ? "border-accent-violet-500 bg-accent-violet-500/10 font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.16)]"
                  : "border-accent-violet-500/25 bg-white/60 text-[#345746] hover:border-accent-violet-500"
              )}
            >
              {f.label} ({counts[f.key]})
            </button>
          ))}
        </div>

        <FormSelect
          value={category}
          onChange={setCategory}
          options={categoryOptions}
          ariaLabel={t("agentStudio.agents.list.allCategories", "All Categories")}
          maxPanelHeight={280}
          className="glass-pill h-9 shrink-0 rounded-xl px-3 text-xs font-medium text-[#345746] max-md:h-11"
        />

        <ul className="scrollbar-thin -mx-1.5 min-h-0 flex-1 list-none overflow-y-auto px-1.5">
          {loading && (
            <li>
              <PageLoader size="md" label={t("common.loading", "Loading…")} />
            </li>
          )}
          {!loading && error && (
            <li className="px-3 py-8 text-center text-sm text-status-danger-text">
              {t("agentStudio.agents.list.loadError", "Failed to load agents.")}
            </li>
          )}
          {!loading && !error && visible.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-ink-muted">
              {t("agentStudio.agents.list.emptyState", "No agents match these filters.")}
            </li>
          )}
          {visible.map((a) => {
            const selected = a.id === selectedId;
            const category = findCategory(a.industry);
            const TypeIcon = category?.icon ?? (a.type === "inbound" ? PhoneIncoming : PhoneOutgoing);
            return (
              <li key={a.id} className="mb-0.5">
                <div
                  className={cn(
                    "relative flex items-center gap-1.5 rounded-[14px] border py-[9px] pl-2.5 pr-1 transition-all duration-200",
                    selected
                      ? cn("border-white/85", category ? tintStyles[category.tint].row : "bg-white/60 shadow-[0_6px_18px_rgba(41,123,85,0.1)]")
                      : "border-transparent hover:bg-white/55"
                  )}
                >
                  {selected && (
                    <span className={cn("absolute -left-1.5 bottom-2 top-2 w-[3px] rounded-[3px]", category ? tintStyles[category.tint].bar : "bg-ink-muted/40")} />
                  )}
                  <Link href={`/agent-studio/agents/${a.id}`} aria-current={selected ? "true" : undefined} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                    <span
                      className={cn(
                        "flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[14px] border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]",
                        category
                          ? tintStyles[category.tint].soft
                          : "bg-ink/[0.06] text-ink-muted"
                      )}
                    >
                      <TypeIcon size={20} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <strong className="truncate text-[13.5px] text-ink">
                        {a.name || t("agentStudio.agents.list.card.untitled", "Untitled Agent")}
                      </strong>
                      <small className="truncate text-[11.5px] text-ink-muted">
                        {[a.client, a.industry].filter(Boolean).join(" · ") || t("agentStudio.agents.list.card.noIndustry", "No industry set")}
                      </small>
                    </span>
                  </Link>
                  {/* Only whether calls reach this agent, and with which version. Unsaved edits do not change it. */}
                  <StatusPill status={a.status === "active" ? "success" : "neutral"}>
                    {a.status === "active"
                      ? `${t("agentStudio.builder.liveBadge", "LIVE")}${a.currentPublishedVersion ? ` v${a.liveVersion}` : ""}`
                      : t("agentStudio.agents.list.notLive", "Not live")}
                  </StatusPill>
                  <EditOnly sub="agent_studio.agents">
                    <RowMenu agent={a} onDelete={() => setDeleteTarget(a)} />
                  </EditOnly>
                </div>
              </li>
            );
          })}
        </ul>
        </>
        )}
      </div>

      <GlassDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        icon={Trash2}
        width="max-w-[460px]"
        title={t("agentStudio.agents.list.deleteTitle", "Delete agent")}
        subtitle={deleteTarget?.name}
        footer={
          <DialogFooter
            danger
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => deleteTarget && remove(deleteTarget)}
            confirmLabel={t("common.delete", "Delete")}
          />
        }
      >
        <p className="text-[14px] text-ink">
          {t("agentStudio.agents.list.deleteConfirm", "Delete {name}?").replace("{name}", deleteTarget?.name || "")}
        </p>
        <RecycleBinNotice kind="agent" />
      </GlassDialog>
    </aside>
  );
}
