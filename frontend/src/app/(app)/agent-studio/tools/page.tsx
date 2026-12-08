"use client";

import { useEffect, useMemo, useState } from "react";
import { Link2, Pencil, Plus, RotateCcw, Search, Sparkle, Trash2, EllipsisVertical, Wrench } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { GlassCard } from "@/components/ui/glass-card";
import { ToolEditorDrawer } from "@/features/agent-studio/components/tool-editor-drawer";
import { deleteTool, listTools, removeTool, restoreTool, type ToolRecord, type ToolView } from "@/features/agent-studio/api/tools";
import { useT } from "@/lib/i18n/language-provider";
import { PageLoader } from "@/components/ui/loader";
import { TighteningWrench } from "@/components/ui/tightening-wrench";
import { EditOnly, ItemGate } from "@/lib/auth/use-access";
import { ACTION_CAP, TOOLS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default function ToolsPage() {
  const t = useT();
  const [tools, setTools] = useState<ToolRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<ToolRecord | null>(null);
  // "active": the tools in use. "deleted": the Deleted tools view, where a tool can be restored or deleted for good.
  const [view, setView] = useState<ToolView>("active");

  function reload(v: ToolView = view) {
    listTools(v)
      .then(setTools)
      .catch(() => setTools([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    reload(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  function switchView(next: ToolView) {
    if (next === view) return;
    setLoading(true);
    setTools([]);
    setSearch("");
    setView(next);
  }

  const filtered = useMemo(
    () => tools.filter((tool) => !search || tool.name.toLowerCase().includes(search.toLowerCase())),
    [tools, search]
  );

  function openNew() {
    setEditingTool(null);
    setEditorOpen(true);
  }

  function openEdit(tool: ToolRecord) {
    setEditingTool(tool);
    setEditorOpen(true);
  }

  function handleSaved(tool: ToolRecord) {
    setTools((prev) => (prev.some((x) => x.id === tool.id) ? prev.map((x) => (x.id === tool.id ? tool : x)) : [tool, ...prev]));
  }

  // Delete on an active tool moves it to Deleted tools.
  async function handleDelete(id: string) {
    setTools((prev) => prev.filter((x) => x.id !== id));
    try {
      await deleteTool(id);
    } catch {
      reload();
    }
  }

  // From Deleted tools back to the active tools.
  async function handleRestore(id: string) {
    setTools((prev) => prev.filter((x) => x.id !== id));
    try {
      await restoreTool(id);
    } catch {
      reload();
    }
  }

  // Delete in Deleted tools: the tool leaves this company and all its users. It stays in the database; only the Super Admin can give it back.
  async function handleRemove(tool: ToolRecord) {
    const question = t("agentStudio.tools.removeConfirm", "Delete this tool? It will be removed from your account. Only the Super Admin can bring it back.");
    if (!window.confirm(`${tool.name}\n\n${question}`)) return;
    setTools((prev) => prev.filter((x) => x.id !== tool.id));
    try {
      await removeTool(tool.id);
    } catch {
      reload();
    }
  }

  return (
    <>
      <AgentStudioPageHeader
        title={t("agentStudio.header.tools.title", "Tools")}
        subtitle={t("agentStudio.header.tools.subtitle", "Create and manage the tools your voice agents can call during conversations.")}
      />

      <ToolbarRow className="!border-white/60 !px-4 !py-3 sm:!px-[22px] sm:!py-3.5">
        <label className="glass-pill flex h-11 w-full max-w-[360px] items-center gap-2.5 rounded-2xl px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("agentStudio.tools.searchPlaceholder", "Search tools…")}
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
        {tools.length > 0 && (
          <span className="text-[13px] text-ink-muted">
            {filtered.length} {filtered.length === 1 ? "tool" : "tools"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-3">
          <div role="tablist" aria-label={t("agentStudio.tools.viewSwitch", "Tools view")} className="flex rounded-2xl border border-white/70 bg-white/50 p-1">
            {(["active", "deleted"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => switchView(v)}
                className={`rounded-xl px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                  view === v ? "bg-accent-violet-500 text-white shadow-sm" : "text-ink-muted hover:text-ink"
                }`}
              >
                {v === "active" ? t("agentStudio.tools.view.active", "Active") : t("agentStudio.tools.view.deleted", "Deleted tools")}
              </button>
            ))}
          </div>
          {view === "active" && (
            <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.newTool}>
              <BlueButton onClick={openNew} className="h-11 !rounded-2xl !px-5">
                <Plus size={16} /> {t("agentStudio.tools.newTool", "New Tool")}
              </BlueButton>
            </ItemGate>
          )}
        </div>
      </ToolbarRow>

      <ContentRegion className="p-3 sm:p-[22px]">
        {loading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : filtered.length === 0 ? (
          tools.length === 0 ? (
            view === "deleted" ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 text-center">
                <Trash2 className="text-ink-muted" size={26} />
                <p className="text-sm text-ink-muted">{t("agentStudio.tools.deletedEmpty", "No deleted tools.")}</p>
              </div>
            ) : (
              <EmptyTools onCreate={openNew} />
            )
          ) : (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 text-center">
              <Search className="text-ink-muted" size={26} />
              <p className="text-sm text-ink-muted">
                {t("agentStudio.tools.emptyState", "No tools match this search.")}
              </p>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((tool) => (
              <ToolCard
                key={tool.id}
                tool={tool}
                view={view}
                onEdit={() => openEdit(tool)}
                onDelete={() => handleDelete(tool.id)}
                onRestore={() => handleRestore(tool.id)}
                onRemove={() => handleRemove(tool)}
              />
            ))}
          </div>
        )}
      </ContentRegion>

      <ToolEditorDrawer open={editorOpen} tool={editingTool} onClose={() => setEditorOpen(false)} onSaved={handleSaved} />
    </>
  );
}

function EmptyTools({ onCreate }: { onCreate: () => void }) {
  const t = useT();
  return (
    <div className="relative flex h-full min-h-[480px] flex-col items-center justify-center overflow-hidden px-6 py-10 text-center">
      {/* faint orbit lines + dots behind the icon */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full text-accent-violet-500/10" aria-hidden="true" preserveAspectRatio="none">
        <ellipse cx="8%" cy="62%" rx="26%" ry="46%" fill="none" stroke="currentColor" strokeDasharray="3 5" />
        <ellipse cx="92%" cy="30%" rx="24%" ry="52%" fill="none" stroke="currentColor" strokeDasharray="3 5" />
      </svg>
      <span className="pointer-events-none absolute left-[18%] top-[56%] h-2.5 w-2.5 rounded-full bg-accent-violet-400/30" />
      <span className="pointer-events-none absolute right-[18%] top-[58%] h-3 w-3 rounded-full bg-accent-blue-400/25" />

      <div className="relative mb-7 flex h-[150px] w-[150px] items-center justify-center rounded-full border border-white/70 bg-white/40 shadow-[0_8px_32px_rgba(41,123,85,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl">
        <span className="glass-tile flex h-[84px] overflow-hidden w-[84px] items-center justify-center rounded-[26px] shadow-[0_18px_40px_rgba(41,123,85,0.22),inset_0_1px_0_#fff]">
          <TighteningWrench size={52} />
        </span>
        <Sparkle size={18} fill="currentColor" className="star-twinkle absolute -left-1 top-5 text-accent-violet-400" />
        <Sparkle size={14} fill="currentColor" className="star-twinkle star-twinkle-b absolute -right-2 bottom-5 text-accent-blue-300" />
      </div>

      <h2 className="font-display text-[26px] font-bold tracking-[-0.03em] text-ink">
        {t("agentStudio.tools.empty.title", "No tools configured yet")}
      </h2>
      <p className="mt-2.5 max-w-[440px] text-[15px] leading-relaxed text-ink-muted">
        {t("agentStudio.tools.empty.body", "Create a tool to let your voice agents securely call APIs and perform actions during conversations.")}
      </p>

      <div className="mt-6">
        <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.newTool}>
          <BlueButton onClick={onCreate} className="h-12 !rounded-2xl !px-7 !text-[14.5px]">
            <Plus size={17} /> {t("agentStudio.tools.empty.cta", "Create your first tool")}
          </BlueButton>
        </ItemGate>
      </div>

      <div className="mt-6 flex w-[340px] max-w-full items-center gap-3 text-[13px] text-ink-muted">
        <span className="h-px flex-1 bg-accent-violet-500/20" />
        {t("agentStudio.tools.empty.or", "or")}
        <span className="h-px flex-1 bg-accent-violet-500/20" />
      </div>
      <p className="mt-4 flex items-center gap-3 text-[13px] text-ink-muted">
        <span className="glass-tile flex h-9 w-9 items-center justify-center rounded-full">
          <Link2 size={16} />
        </span>
        {t("agentStudio.tools.empty.hint", "Connect an API endpoint to enable real-time actions for your agents.")}
      </p>
    </div>
  );
}

function ToolCard({
  tool,
  view,
  onEdit,
  onDelete,
  onRestore,
  onRemove,
}: {
  tool: ToolRecord;
  view: ToolView;
  onEdit: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const inDeleted = view === "deleted";

  return (
    <GlassCard
      className={`group flex flex-col gap-3 p-5 ${inDeleted ? "" : "cursor-pointer hover:-translate-y-0.5 hover:shadow-glass-lg"}`}
      onClick={inDeleted ? undefined : onEdit}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px]">
            <Wrench size={18} />
          </span>
          <p className="min-w-0 truncate font-display text-base font-bold text-ink">{tool.name}</p>
        </div>
        {!inDeleted && (
        <EditOnly sub="agent_studio.tools">
        <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink max-sm:-mr-2 max-sm:-mt-2 max-sm:flex max-sm:h-10 max-sm:w-10 max-sm:items-center max-sm:justify-center"
            aria-label={t("agentStudio.tools.catalogTools.rowMenu", "Row actions")}
          >
            <EllipsisVertical size={15} />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-20 w-36 overflow-hidden rounded-[14px] border border-white bg-white/90 p-1 shadow-glass-lg backdrop-blur-2xl">
                <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.editTool} className="flex w-full">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit();
                    }}
                    className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600 max-sm:py-3"
                  >
                    <Pencil size={13} /> {t("common.edit", "Edit")}
                  </button>
                </ItemGate>
                <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.deleteTool} className="flex w-full">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete();
                    }}
                    className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-status-danger-text hover:bg-status-danger-bg max-sm:py-3"
                  >
                    <Trash2 size={13} /> {t("common.delete", "Delete")}
                  </button>
                </ItemGate>
              </div>
            </>
          )}
        </div>
        </EditOnly>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-accent-violet-600">
          {tool.httpMethod}
        </span>
        <span className="truncate text-xs text-ink-muted">{tool.parameters.length} params</span>
      </div>

      {tool.description && <p className="line-clamp-2 text-xs text-ink-muted">{tool.description}</p>}

      <p className="mt-auto truncate border-t border-ink/10 pt-3 font-mono text-[11px] text-ink-muted">
        {tool.url}
      </p>
      <p className="text-[11px] text-ink-muted">
        {inDeleted && tool.deletedAt
          ? `${t("agentStudio.tools.deletedOn", "Deleted")} ${fmtDate(tool.deletedAt)}`
          : `${t("agentStudio.tools.catalogTools.added", "Added")} ${fmtDate(tool.createdAt)}`}
      </p>
      {inDeleted && (
        <div className="flex items-center gap-2 border-t border-ink/10 pt-3">
          <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.deleteTool}>
            <button
              onClick={onRestore}
              className="flex items-center gap-1.5 rounded-[10px] border border-accent-violet-500/25 bg-accent-violet-500/10 px-3 py-1.5 text-[12.5px] font-semibold text-accent-violet-600 hover:bg-accent-violet-500/15"
            >
              <RotateCcw size={13} /> {t("agentStudio.tools.restore", "Restore")}
            </button>
          </ItemGate>
          <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.deleteTool}>
            <button
              onClick={onRemove}
              className="flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold text-status-danger-text hover:bg-status-danger-bg"
            >
              <Trash2 size={13} /> {t("common.delete", "Delete")}
            </button>
          </ItemGate>
        </div>
      )}
    </GlassCard>
  );
}
