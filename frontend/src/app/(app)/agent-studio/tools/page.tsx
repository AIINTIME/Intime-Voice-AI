"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, EllipsisVertical, Wrench } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { ToolbarSearch } from "@/features/calls/components/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { ToolEditorDrawer } from "@/features/agent-studio/components/tool-editor-drawer";
import { deleteTool, listTools, type ToolRecord } from "@/features/agent-studio/api/tools";
import { useT } from "@/lib/i18n/language-provider";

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

  function reload() {
    listTools()
      .then(setTools)
      .catch(() => setTools([]))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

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

  async function handleDelete(id: string) {
    setTools((prev) => prev.filter((x) => x.id !== id));
    try {
      await deleteTool(id);
    } catch {
      reload();
    }
  }

  return (
    <>
      <AgentStudioPageHeader title={t("agentStudio.tools.title", "Tools")} />

      <ToolbarRow>
        <ToolbarSearch value={search} onChange={setSearch} placeholder={t("agentStudio.tools.searchPlaceholder", "Search tools…")} />
        <div className="ml-auto">
          <BlueButton onClick={openNew}>
            <Plus size={15} /> {t("agentStudio.tools.newTool", "New Tool")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {!loading && filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Wrench className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {tools.length === 0
                ? t("agentStudio.tools.noToolsYet", "No tools yet — create one to let agents call it during real calls.")
                : t("agentStudio.tools.emptyState", "No tools match this search.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((tool) => (
              <ToolCard key={tool.id} tool={tool} onEdit={() => openEdit(tool)} onDelete={() => handleDelete(tool.id)} />
            ))}
          </div>
        )}
      </ContentRegion>

      <ToolEditorDrawer open={editorOpen} tool={editingTool} onClose={() => setEditorOpen(false)} onSaved={handleSaved} />
    </>
  );
}

function ToolCard({ tool, onEdit, onDelete }: { tool: ToolRecord; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <GlassCard className="flex cursor-pointer flex-col gap-3 p-5" onClick={onEdit}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-display text-base font-bold text-ink dark:text-ink-dark">{tool.name}</p>
        <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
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
        <span className="rounded-full bg-ink/5 px-2.5 py-1 font-mono text-[10px] font-semibold text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
          {tool.httpMethod}
        </span>
        <span className="truncate text-xs text-ink-muted dark:text-ink-dark-muted">{tool.parameters.length} params</span>
      </div>

      {tool.description && <p className="line-clamp-2 text-xs text-ink-muted dark:text-ink-dark-muted">{tool.description}</p>}

      <p className="mt-auto truncate border-t border-ink/10 pt-3 font-mono text-[11px] text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
        {tool.url}
      </p>
      <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">
        {t("agentStudio.tools.catalogTools.added", "Added")} {fmtDate(tool.createdAt)}
      </p>
    </GlassCard>
  );
}
