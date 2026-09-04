"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, PlayCircle, Pencil, Trash2, EllipsisVertical, Wrench } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/features/calls/components/form-controls";
import { ToolTestPill } from "@/features/agent-studio/components/badges";
import { Drawer } from "@/components/ui/drawer";
import { GlassCard } from "@/components/ui/glass-card";
import { tools, type Tool, type ToolType } from "@/features/agent-studio/data/agent-studio";
import { StatusPill } from "@/components/ui/status-pill";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import {
  NewToolModal,
  ToolConfigDrawer,
  CustomFunctionModal,
  loadStoredTools,
  TOOLS_STORAGE_KEY,
  type StoredTool,
} from "@/features/agent-studio/components/new-tool-modal";
import { TOOL_CATALOG, CATEGORY_COLORS } from "@/features/agent-studio/data/tool-catalog";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default function ToolsPage() {
  const t = useT();
  const typeOptions: { label: string; value: string }[] = [
    { label: t("agentStudio.tools.allTypes", "All Types"), value: "all" },
    { label: t("agentStudio.tools.types.function", "Function"), value: "function" },
    { label: t("agentStudio.tools.types.api", "API"), value: "API" },
    { label: t("agentStudio.tools.types.transfer", "Transfer"), value: "transfer" },
    { label: t("agentStudio.tools.types.booking", "Booking"), value: "booking" },
  ];

  const [typeFilter, setTypeFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Tool | null>(null);
  const [newToolOpen, setNewToolOpen] = useState(false);
  const [storedTools, setStoredTools] = useState<StoredTool[]>([]);
  const [editingTool, setEditingTool] = useState<StoredTool | null>(null);

  useEffect(() => {
    setStoredTools(loadStoredTools());
  }, []);

  const editingCatalogEntry = useMemo(
    () => (editingTool ? TOOL_CATALOG.find((c) => c.name === editingTool.name) ?? null : null),
    [editingTool]
  );
  const editingIsCustomFunction = editingTool ? editingCatalogEntry === null : false;

  const persistStoredTools = (next: StoredTool[]) => {
    setStoredTools(next);
    window.localStorage.setItem(TOOLS_STORAGE_KEY, JSON.stringify(next));
  };

  const handleDeleteStoredTool = (id: string) => {
    persistStoredTools(storedTools.filter((tool) => tool.id !== id));
  };

  const handleToolSaved = (tool: StoredTool) => {
    setStoredTools((prev) => {
      const exists = prev.some((t) => t.id === tool.id);
      return exists ? prev.map((t) => (t.id === tool.id ? tool : t)) : [...prev, tool];
    });
  };

  const scopeOptions = [
    { label: t("agentStudio.tools.allScopes", "All Scopes"), value: "all" },
    { label: t("agentStudio.tools.global", "Global"), value: "global" },
    ...Array.from(new Set(tools.map((tool) => tool.scope).filter((s) => s !== "global"))).map((s) => ({ label: s as string, value: s as string })),
  ];

  const filtered = useMemo(() => {
    return tools.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (scopeFilter !== "all" && t.scope !== scopeFilter) return false;
      if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [typeFilter, scopeFilter, search]);

  return (
    <>
      <AgentStudioPageHeader title={t("agentStudio.tools.title", "Tools")} />

      <ToolbarRow>
        <ToolbarSelect value={typeFilter} onChange={setTypeFilter} options={typeOptions} />
        <ToolbarSelect value={scopeFilter} onChange={setScopeFilter} options={scopeOptions} />
        <ToolbarSearch value={search} onChange={setSearch} placeholder={t("agentStudio.tools.searchPlaceholder", "Search tools…")} />
        <div className="ml-auto">
          <BlueButton onClick={() => setNewToolOpen(true)}>
            <Plus size={15} /> {t("agentStudio.tools.newTool", "New Tool")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Wrench className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.tools.emptyState", "No tools match these filters.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((tool) => (
              <ToolCard key={tool.id} tool={tool} onOpen={() => setDetail(tool)} />
            ))}
          </div>
        )}

        <div className="mt-6">
          <h3 className="mb-3 text-sm font-semibold text-ink dark:text-ink-dark">
            {t("agentStudio.tools.catalogTools.title", "Tools from Catalog")}
          </h3>
          {storedTools.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <Wrench className="text-ink-muted dark:text-ink-dark-muted" size={28} />
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.tools.catalogTools.emptyState", "No tools added from the catalog yet.")}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {storedTools.map((tool) => (
                <StoredToolCard
                  key={tool.id}
                  tool={tool}
                  onEdit={() => setEditingTool(tool)}
                  onDelete={() => handleDeleteStoredTool(tool.id)}
                />
              ))}
            </div>
          )}
        </div>
      </ContentRegion>

      <Drawer open={!!detail} onClose={() => setDetail(null)} title={detail?.name ?? ""} subtitle={detail?.description} width="w-[760px]">
        {detail && <ToolDetail tool={detail} />}
      </Drawer>

      <NewToolModal open={newToolOpen} onClose={() => setNewToolOpen(false)} onToolSaved={handleToolSaved} />

      {editingTool && !editingIsCustomFunction && (
        <ToolConfigDrawer
          tool={editingCatalogEntry}
          editingTool={editingTool}
          onClose={() => setEditingTool(null)}
          onSave={(updated) => {
            handleToolSaved(updated);
            setEditingTool(null);
          }}
        />
      )}

      {editingTool && editingIsCustomFunction && (
        <CustomFunctionModal
          open
          editingTool={editingTool}
          onClose={() => setEditingTool(null)}
          onSave={(updated) => {
            handleToolSaved(updated);
            setEditingTool(null);
          }}
        />
      )}
    </>
  );
}

function CategoryBadge({ category }: { category: StoredTool["category"] }) {
  const colors = CATEGORY_COLORS[category];
  return (
    <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", colors.bg, colors.text, colors.darkBg, colors.darkText)}>
      {category}
    </span>
  );
}

function StoredToolCard({ tool, onEdit, onDelete }: { tool: StoredTool; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <GlassCard className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-display text-base font-bold text-ink dark:text-ink-dark">{tool.name}</p>
        <div className="relative shrink-0">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
            aria-label={t("agentStudio.tools.catalogTools.rowMenu", "Row actions")}
          >
            <EllipsisVertical size={15} />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-20 w-36 overflow-hidden rounded-xl border border-ink/10 bg-white shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/10"
                >
                  <Pencil size={13} /> {t("common.edit", "Edit")}
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-status-danger-text hover:bg-status-danger-bg dark:text-status-danger dark:hover:bg-status-danger/15"
                >
                  <Trash2 size={13} /> {t("common.delete", "Delete")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <CategoryBadge category={tool.category} />
        <StatusPill status="success">{t("agentStudio.tools.catalogTools.statusActive", "Active")}</StatusPill>
      </div>

      <p className="mt-auto border-t border-ink/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
        {t("agentStudio.tools.catalogTools.added", "Added")} {fmtDate(tool.createdAt)}
      </p>
    </GlassCard>
  );
}

function ToolCard({ tool, onOpen }: { tool: Tool; onOpen: () => void }) {
  const t = useT();
  return (
    <GlassCard className="flex cursor-pointer flex-col gap-3 p-5" onClick={onOpen}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-display text-base font-bold text-ink dark:text-ink-dark">{tool.name}</p>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className="shrink-0 text-xs font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-300"
        >
          {t("agentStudio.tools.open", "Open")}
        </button>
      </div>

      <div className="flex items-center gap-2">
        <TypeBadge type={tool.type} />
        <span className="truncate text-xs text-ink-muted dark:text-ink-dark-muted">
          {tool.scope === "global" ? t("agentStudio.tools.global", "Global") : tool.scope}
        </span>
      </div>

      <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
        {tool.usedByAgentIds.length} {tool.usedByAgentIds.length !== 1 ? t("agentStudio.tools.agentsPlural", "agents") : t("agentStudio.tools.agentSingular", "agent")}
      </p>

      <div className="mt-auto border-t border-ink/10 pt-3 dark:border-white/10">
        <ToolTestPill status={tool.lastTestStatus} />
      </div>
    </GlassCard>
  );
}

function TypeBadge({ type }: { type: ToolType }) {
  const tone = type === "transfer" ? "info" : type === "booking" ? "success" : type === "API" ? "warning" : "neutral";
  return <StatusPill status={tone as "info" | "success" | "warning" | "neutral"}>{type}</StatusPill>;
}

function ToolDetail({ tool }: { tool: Tool }) {
  const t = useT();
  const [payload, setPayload] = useState(
    JSON.stringify(Object.fromEntries(tool.paramsIn.map((p) => [p.name, p.type === "number" ? 0 : p.type === "boolean" ? false : ""])), null, 2)
  );
  const [firing, setFiring] = useState(false);
  const [response, setResponse] = useState<string | null>(null);

  function fire() {
    setFiring(true);
    setResponse(null);
    setTimeout(() => {
      setResponse(
        JSON.stringify(
          {
            status: tool.lastTestStatus === "failed" ? 500 : 200,
            latency_ms: 284,
            response: Object.fromEntries(tool.paramsOut.map((p) => [p.name, p.type === "number" ? 42 : p.type === "boolean" ? true : "sample_value"])),
          },
          null,
          2
        )
      );
      setFiring(false);
    }, 900);
  }

  return (
    <div className="grid h-full grid-cols-2 gap-0">
      {/* Schema editor — 6 cols */}
      <div className="flex flex-col gap-4 border-r border-ink/10 p-6 dark:border-white/10">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.tools.detail.paramsIn", "Params In")}</p>
        <ParamTable params={tool.paramsIn} />
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.tools.detail.paramsOut", "Params Out")}</p>
        <ParamTable params={tool.paramsOut} />
      </div>

      {/* Test harness — 6 cols */}
      <div className="flex flex-col gap-4 p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.tools.detail.testHarness", "Test Harness")}</p>
        <textarea
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          rows={8}
          className="scrollbar-thin w-full resize-none rounded-xl bg-base px-3 py-2 font-mono text-xs text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
        />
        <button
          onClick={fire}
          disabled={firing}
          className="flex items-center justify-center gap-2 rounded-xl bg-accent-teal-50 px-4 py-2 text-sm font-medium text-accent-teal-700 hover:brightness-95 disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
        >
          <PlayCircle size={15} /> {firing ? t("agentStudio.tools.detail.firing", "Firing…") : t("agentStudio.tools.detail.fireTestPayload", "Fire Test Payload")}
        </button>
        {response && (
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.tools.detail.rawResponse", "Raw Response")}</p>
            <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-[#0F1220] px-4 py-3 font-mono text-xs text-accent-teal-300">
              {response}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

function ParamTable({ params }: { params: Tool["paramsIn"] }) {
  const t = useT();
  if (params.length === 0) {
    return <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.tools.detail.noFields", "No fields.")}</p>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {params.map((p) => (
        <div key={p.name} className="rounded-lg bg-base px-3 py-2 text-xs shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-ink dark:text-ink-dark">{p.name}</span>
            <span className="rounded bg-ink/5 px-1.5 py-0.5 text-[10px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">{p.type}</span>
            {p.required && <span className="text-[10px] font-semibold text-status-danger-text dark:text-status-danger">{t("agentStudio.tools.detail.required", "required")}</span>}
          </div>
          <p className="mt-0.5 text-ink-muted dark:text-ink-dark-muted">{p.description}</p>
        </div>
      ))}
    </div>
  );
}
