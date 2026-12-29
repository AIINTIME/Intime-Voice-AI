"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, Copy, Layers, Link2, Pencil, Plus, RotateCcw, Search, Sparkle, Trash2, EllipsisVertical, Wrench } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { GlassCard } from "@/components/ui/glass-card";
import { RecycleBinIcon } from "@/components/ui/recycle-bin-icon";
import { ToolEditorDrawer } from "@/features/agent-studio/components/tool-editor-drawer";
import { ToolViewPanel } from "@/features/agent-studio/components/tool-view-panel";
import { deleteTool, listTools, removeTool, restoreTool, type ToolRecord, type ToolView } from "@/features/agent-studio/api/tools";
import { useT } from "@/lib/i18n/language-provider";
import { PageLoader } from "@/components/ui/loader";
import { TighteningWrench } from "@/components/ui/tightening-wrench";
import { EditOnly, ItemGate } from "@/lib/auth/use-access";
import { ACTION_CAP, TOOLS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { DialogFooter, GlassDialog } from "@/features/telephony/components/telephony-ui";
import { RecycleBinNotice, usePreloadRecycleBinNotice } from "@/features/settings/components/recycle-bin/recycle-bin-notice";

const SWITCH_OUT_MS = 200;

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default function ToolsPage() {
  usePreloadRecycleBinNotice();
  const t = useT();
  const [tools, setTools] = useState<ToolRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  // The tool open in the read-only view, with the card it grew out of (the card is where the closing animation lands).
  // `edit`: opened from the card's menu, straight into the edit form.
  const [viewing, setViewing] = useState<{ tool: ToolRecord; el: HTMLElement; rect: DOMRect; edit: boolean } | null>(null);
  // True from the moment the view starts folding back into its card: the toolbar and cards fade back in then.
  const [viewClosing, setViewClosing] = useState(false);
  const coverPage = viewing !== null && !viewClosing; // the tool view is open and owns the area
  // "active": the tools in use. "deleted": the Deleted tools view, where a tool can be restored or deleted for good.
  const [view, setView] = useState<ToolView>("active");
  // Switching Active <-> Recycle Bin: the old cards slide out (`leaving`), then the new ones slide in from the other side (`enterClass`).
  const [leaving, setLeaving] = useState(false);
  const [enterClass, setEnterClass] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ToolRecord | null>(null);
  const switchTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(switchTimer.current), []);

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
    if (next === view || leaving) return;
    const forward = next === "deleted";
    const motionOk = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const swap = () => {
      setLoading(true);
      setTools([]);
      setSearch("");
      setView(next);
      setEnterClass(motionOk ? (forward ? "view-slide-fwd" : "view-slide-back") : "");
      setLeaving(false);
    };
    if (!motionOk) {
      swap();
      return;
    }
    setLeaving(true);
    switchTimer.current = window.setTimeout(swap, SWITCH_OUT_MS);
  }

  const filtered = useMemo(
    () => tools.filter((tool) => !search || tool.name.toLowerCase().includes(search.toLowerCase())),
    [tools, search]
  );

  // A new tool is made in the drawer; an existing tool is viewed and edited inside the page (see ToolViewPanel).
  function openNew() {
    setEditorOpen(true);
  }

  function openTool(tool: ToolRecord, el: HTMLElement, edit: boolean) {
    setViewClosing(false);
    setViewing({ tool, el, rect: el.getBoundingClientRect(), edit });
  }

  function handleSaved(tool: ToolRecord) {
    setTools((prev) => (prev.some((x) => x.id === tool.id) ? prev.map((x) => (x.id === tool.id ? tool : x)) : [tool, ...prev]));
  }

  // Delete on an active tool moves it to Deleted tools.
  async function handleDelete(id: string) {
    setDeleteTarget(null);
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

      {/* The toolbar and the cards share one wrapper so the tool view can cover exactly that area. */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <ToolbarRow className={`!border-b-0 !bg-transparent !px-4 !py-3 transition-opacity duration-300 sm:!px-[26px] sm:!py-4 ${coverPage ? "pointer-events-none opacity-0" : ""}`}>
        <label className="glass-pill flex h-12 w-full max-w-[360px] items-center gap-3 rounded-2xl px-4 max-sm:min-w-0 max-sm:w-auto max-sm:max-w-none max-sm:flex-1 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
          <Search size={18} className="shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("agentStudio.tools.searchPlaceholder", "Search tools…")}
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
        {tools.length > 0 && (
          // Phones: the count sits to the left of the search box, on the same row.
          <span className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-white max-sm:order-first bg-[#dcf3e7]/80 px-3.5 text-[13.5px] font-bold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
            <Layers size={16} />
            {filtered.length} {filtered.length === 1 ? "tool" : "tools"}
          </span>
        )}
        {/* Phones: the two controls stack at full width (New Tool, then the Active / Recycle Bin switch) so no label has to wrap. */}
        <div className="ml-auto flex items-center gap-4 max-sm:ml-0 max-sm:w-full max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
          {view === "active" && (
            <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.newTool} className="inline-flex max-sm:order-2 max-sm:w-full">
              <div className="fade-in flex items-center gap-4 max-sm:order-2 max-sm:w-full">
                <BlueButton variant="outline" onClick={openNew} className="h-11 !rounded-2xl !px-5 whitespace-nowrap max-sm:w-full max-sm:justify-center">
                  <Plus size={17} /> {t("agentStudio.tools.addNewTool", "Add New Tool")}
                </BlueButton>
                <span className="hidden h-9 w-px bg-ink/15 sm:block" aria-hidden="true" />
              </div>
            </ItemGate>
          )}
          <div
            role="tablist"
            aria-label={t("agentStudio.tools.viewSwitch", "Tools view")}
            className="relative grid grid-cols-2 rounded-2xl max-sm:order-1 border border-accent-violet-500/20 bg-white/55 p-1 shadow-[0_4px_14px_rgba(41,123,85,0.07),inset_0_1px_0_#fff]"
          >
            {/* The green pill glides between the two tabs. */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-xl bg-gradient-accent shadow-[0_6px_14px_rgba(41,123,85,0.3)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                view === "deleted" ? "translate-x-full" : "translate-x-0"
              }`}
            />
            {(["active", "deleted"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => switchView(v)}
                className={`group/bin relative z-10 flex items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2 text-[13.5px] font-semibold max-sm:min-h-11 transition-colors duration-300 ${
                  view === v
                    ? "text-white [text-shadow:0_1px_1px_rgba(19,43,32,0.25)]"
                    : "text-ink hover:text-accent-violet-600"
                }`}
              >
                {v === "active" ? (
                  t("agentStudio.tools.view.active", "Active")
                ) : (
                  <>
                    <RecycleBinIcon variant="outline" size={17} />
                    {t("agentStudio.tools.recycleBin", "Recycle Bin")}
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      </ToolbarRow>

      <ContentRegion className={`relative p-3 transition-opacity duration-300 sm:p-[22px] sm:pt-2 ${coverPage ? "pointer-events-none opacity-0" : ""}`}>
        {/* soft mint waves in the lower right of the page */}
        <svg
          className="pointer-events-none absolute bottom-0 right-0 h-[55%] w-[70%] max-w-[900px]"
          viewBox="0 0 900 400"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path d="M900 120C760 140 700 250 520 290C380 322 220 300 120 400H900Z" fill="#d6f1e3" opacity="0.5" />
          <path d="M900 210C800 230 740 320 620 350C540 372 480 366 420 400H900Z" fill="#c9ecd9" opacity="0.5" />
        </svg>
        <div
          className="relative h-full transition-[opacity,transform] duration-200 ease-in motion-reduce:transition-none"
          style={leaving ? { opacity: 0, transform: `translateX(${view === "active" ? -24 : 24}px)` } : undefined}
        >
        {loading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : filtered.length === 0 ? (
          tools.length === 0 ? (
            view === "deleted" ? (
              <div className={`flex h-full min-h-[240px] flex-col items-center justify-center gap-2 text-center ${enterClass}`}>
                <RecycleBinIcon variant="outline" size={30} className="text-ink-muted" />
                <p className="text-sm text-ink-muted">{t("agentStudio.tools.recycleBinEmpty", "Recycle Bin is empty.")}</p>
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
          <div className="relative grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((tool, i) => (
              <ToolCard
                key={tool.id}
                enterClass={enterClass}
                enterDelay={Math.min(i, 8) * 45}
                tool={tool}
                view={view}
                hidden={viewing?.tool.id === tool.id}
                onOpen={(el) => openTool(tool, el, false)}
                onOpenEdit={(el) => openTool(tool, el, true)}
                onDelete={() => setDeleteTarget(tool)}
                onRestore={() => handleRestore(tool.id)}
                onRemove={() => handleRemove(tool)}
              />
            ))}
          </div>
        )}
        </div>
      </ContentRegion>
      {viewing && (
        <ToolViewPanel
          key={viewing.tool.id}
          tool={viewing.tool}
          startInEdit={viewing.edit}
          deleted={view === "deleted"}
          getOrigin={() => (viewing.el.isConnected ? viewing.el.getBoundingClientRect() : null)}
          fallbackRect={viewing.rect}
          onSaved={(saved) => {
            handleSaved(saved);
            setViewing((v) => (v ? { ...v, tool: saved } : v));
          }}
          onDelete={() => setDeleteTarget(viewing.tool)}
          onCloseStart={() => setViewClosing(true)}
          onClose={() => {
            setViewing(null);
            setViewClosing(false);
          }}
        />
      )}
      </div>

      <ToolEditorDrawer open={editorOpen} tool={null} onClose={() => setEditorOpen(false)} onSaved={handleSaved} />

      <GlassDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        icon={Trash2}
        width="max-w-[460px]"
        title={t("agentStudio.tools.deleteTitle", "Delete tool")}
        subtitle={deleteTarget?.name}
        footer={
          <DialogFooter
            danger
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => deleteTarget && handleDelete(deleteTarget.id)}
            confirmLabel={t("common.delete", "Delete")}
          />
        }
      >
        <p className="text-[14px] text-ink">
          {t("agentStudio.tools.deleteConfirm", "Delete {name}?").replace("{name}", deleteTarget?.name || "")}
        </p>
        <RecycleBinNotice kind="tools" />
      </GlassDialog>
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
  hidden,
  enterClass,
  enterDelay,
  onOpen,
  onOpenEdit,
  onDelete,
  onRestore,
  onRemove,
}: {
  tool: ToolRecord;
  view: ToolView;
  /** Slide-in class used when the grid arrives after switching Active / Recycle Bin, staggered by `enterDelay` ms. */
  enterClass: string;
  enterDelay: number;
  /** True while this tool is open in the view modal, which has taken its place on screen. */
  hidden: boolean;
  onOpen: (el: HTMLElement) => void;
  /** Open this tool straight into its edit form (from the card's menu). */
  onOpenEdit: (el: HTMLElement) => void;
  onDelete: () => void;
  onRestore: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const inDeleted = view === "deleted";

  // The invisible click-catcher inside the card only covers the card (its glass effect traps a fixed layer), so a click anywhere
  // else on the page, or Esc, has to close the menu from here.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function copyUrl(e: React.MouseEvent) {
    e.stopPropagation();
    navigator.clipboard
      ?.writeText(tool.url)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  }

  return (
    <GlassCard
      className={`group flex cursor-pointer flex-col gap-3.5 !rounded-[22px] !p-6 hover:-translate-y-0.5 hover:shadow-glass-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-violet-500/50 sm:!p-7 ${enterClass}`}
      // fill "backwards" only: a held end state would freeze the hover lift
      style={{ opacity: hidden ? 0 : 1, animationDelay: `${enterDelay}ms`, animationFillMode: "backwards" }}
      role="button"
      tabIndex={0}
      aria-label={tool.name}
      onClick={(e) => onOpen(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen(e.currentTarget);
        }
      }}
    >
      {/* soft wave in the card's lower right corner */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
        <svg className="absolute bottom-0 right-0 h-[46%] w-[58%]" viewBox="0 0 300 120" preserveAspectRatio="none" fill="none" aria-hidden="true">
          <path d="M300 18C250 24 215 62 165 82C125 98 70 96 30 120H300Z" fill="#d6f1e3" opacity="0.6" />
        </svg>
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-4">
          <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
            <Wrench size={22} strokeWidth={1.9} />
          </span>
          <p className="min-w-0 truncate font-display text-[17px] font-bold text-ink">{tool.name}</p>
        </div>
        {!inDeleted && (
        <EditOnly sub="agent_studio.tools">
        <div ref={menuRef} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-lg p-1.5 text-ink hover:bg-ink/5 max-sm:-mr-2 max-sm:-mt-2 max-sm:flex max-sm:h-10 max-sm:w-10 max-sm:items-center max-sm:justify-center"
            aria-label={t("agentStudio.tools.catalogTools.rowMenu", "Row actions")}
          >
            <EllipsisVertical size={18} />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-20 w-40 overflow-hidden rounded-[14px] border border-white bg-white/90 p-1 shadow-glass-lg backdrop-blur-2xl">
                <ItemGate sub={TOOLS_SUB} item={ACTION_CAP.editTool} className="flex w-full">
                  <button
                    onClick={(e) => {
                      setMenuOpen(false);
                      const card = e.currentTarget.closest<HTMLElement>('[role="button"]');
                      if (card) onOpenEdit(card);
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
                    className="group/bin flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-status-danger-text hover:bg-status-danger-bg max-sm:py-3"
                  >
                    <RecycleBinIcon variant="outline" size={14} /> {t("agentStudio.tools.recycleBin", "Recycle Bin")}
                  </button>
                </ItemGate>
              </div>
            </>
          )}
        </div>
        </EditOnly>
        )}
      </div>

      <div className="flex items-center gap-3">
        <span className="rounded-full border border-accent-violet-500/45 bg-white/70 px-3 py-1 text-[12px] font-bold tracking-wide text-accent-violet-600">
          {tool.httpMethod}
        </span>
        <span className="truncate text-[13.5px] text-ink-muted">{tool.parameters.length} params</span>
      </div>

      {tool.description && <p className="line-clamp-2 text-[14px] leading-snug text-ink">{tool.description}</p>}

      <div className="mt-auto flex items-center gap-3 border-t border-ink/10 pt-3.5">
        <Link2 size={18} className="shrink-0 text-accent-violet-500" />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-accent-violet-600">{tool.url}</span>
        <button
          type="button"
          onClick={copyUrl}
          aria-label={t("agentStudio.tools.copyUrl", "Copy URL")}
          title={copied ? t("agentStudio.tools.copied", "Copied") : t("agentStudio.tools.copyUrl", "Copy URL")}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-white/80 hover:text-accent-violet-600"
        >
          {copied ? <Check size={17} className="text-accent-violet-600" /> : <Copy size={17} />}
        </button>
      </div>
      <p className="flex items-center gap-3 border-t border-ink/10 pt-3.5 text-[13.5px] text-ink-muted">
        <CalendarDays size={18} className="shrink-0" />
        {inDeleted && tool.deletedAt
          ? `${t("agentStudio.tools.recycledOn", "In Recycle Bin since")} ${fmtDate(tool.deletedAt)}`
          : `${t("agentStudio.tools.catalogTools.added", "Added")} ${fmtDate(tool.createdAt)}`}
      </p>
      {inDeleted && (
        <div className="flex items-center gap-2 border-t border-ink/10 pt-3" onClick={(e) => e.stopPropagation()}>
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
