"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Database,
  EllipsisVertical,
  FilePlus2,
  FileText,
  Info,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import { AgentStudioPageHeader } from "@/features/agent-studio/components/agent-studio-shell";
import { EmbeddingStatusPill } from "@/features/agent-studio/components/badges";
import {
  listCollections,
  getCollection,
  deleteCollection,
  deleteDocument,
  errorReason,
  getLimits,
  getStorageStatus,
  purgeCollection,
  restoreCollection,
  uploadDocument,
  type KnowledgeCollectionRecord,
  type KnowledgeCollectionDetail,
  type KnowledgeLimits,
} from "@/features/agent-studio/api/knowledge";
import { RecycleBinIcon } from "@/components/ui/recycle-bin-icon";
import { CollectionsEmptyArt } from "@/features/agent-studio/components/collections-empty-art";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { useAuth } from "@/lib/auth/auth-context";
import { NewCollectionModal } from "@/features/agent-studio/components/new-collection-modal";
import { TestRetrievalModal } from "@/features/agent-studio/components/test-retrieval-modal";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { ItemGate, VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { ACTION_CAP, KNOWLEDGE_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { DialogFooter, GlassDialog } from "@/features/telephony/components/telephony-ui";
import { RecycleBinNotice, usePreloadRecycleBinNotice } from "@/features/settings/components/recycle-bin/recycle-bin-notice";

/** The file types the server reads (backend app/services/text_extraction.py). Keep the two lists in step. */
const ACCEPTED_FILE_TYPES = ".pdf,.docx,.txt,.md,.markdown,.html,.htm,.json,.csv,.xlsx,.xls,.pptx";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

/** Small ⋮ menu with a single destructive action. */
function RowMenu({ label, deleteLabel, onDelete }: { label: string; deleteLabel: string; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-10 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/70 sm:h-8 sm:w-8"
      >
        <EllipsisVertical size={17} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <ul
            role="menu"
            className="absolute right-0 top-full z-20 mt-1.5 min-w-[170px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl"
          >
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
                className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-status-danger-text hover:bg-status-danger-bg max-sm:py-3"
              >
                <Trash2 size={14} />
                {deleteLabel}
              </button>
            </li>
          </ul>
        </>
      )}
    </div>
  );
}

export default function KnowledgeBasePage() {
  usePreloadRecycleBinNotice();
  const t = useT();
  const [collections, setCollections] = useState<KnowledgeCollectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Phones show the list or the open collection, one at a time.
  const [mobileDetail, setMobileDetail] = useState(false);
  // "active": the working collections list. "trash": the recycle bin — collections someone deleted
  // but hasn't also deleted from the recycle bin, which can still be restored (see
  // backend/app/routers/knowledge.py::list_collections's trash=true).
  const [view, setView] = useState<"active" | "trash">("active");
  // Slide direction for the Collections <-> Recycle Bin switch. Empty until the first switch so the page doesn't animate on load.
  const [slideClass, setSlideClass] = useState("");
  const openView = useCallback((next: "active" | "trash") => {
    setSlideClass(next === "trash" ? "view-slide-fwd" : "view-slide-back");
    setView(next);
  }, []);
  const [trashCollections, setTrashCollections] = useState<KnowledgeCollectionRecord[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // What the platform allows this organization (permission, largest file, most files in total). null until known; the server decides anyway.
  const [limits, setLimits] = useState<KnowledgeLimits | null>(null);
  // True once the server has answered (or failed), so no notice is shown before the first layer is known.
  const [limitsLoaded, setLimitsLoaded] = useState(false);
  const refreshLimits = useCallback(() => {
    getLimits()
      .then(setLimits)
      .catch(() => setLimits(null))
      .finally(() => setLimitsLoaded(true));
  }, []);

  const refresh = useCallback(() => {
    refreshLimits();
    listCollections()
      .then((res) => setCollections(res.collections))
      .catch(() => setCollections([]))
      .finally(() => setLoading(false));
  }, [refreshLimits]);

  const refreshTrash = useCallback(() => {
    setTrashLoading(true);
    listCollections(undefined, { trash: true })
      .then((res) => setTrashCollections(res.collections))
      .catch(() => setTrashCollections([]))
      .finally(() => setTrashLoading(false));
  }, []);

  useEffect(refresh, [refresh]);
  useEffect(refreshTrash, [refreshTrash]);

  // Has the company chosen where its files are stored? undefined: still asking; null: could not be read. Neither locks the page.
  const [storageChosen, setStorageChosen] = useState<boolean | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    getStorageStatus()
      .then((status) => {
        if (!cancelled) setStorageChosen(status.chosen);
      })
      .catch(() => {
        if (!cancelled) setStorageChosen(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // The platform (Super Admin) decides per company whether it may use Settings > Database Setup. Without Database Setup at Edit, a company that has not chosen its storage has no way to configure it.
  const { user } = useAuth();
  const databaseSetupOff = user?.companyAccess !== undefined && user.companyAccess["settings.database_setup"] !== "edit";
  // Three layers, checked in this order: (1) the Knowledge Base is activated for the company, (2) it may use Database Setup,
  // (3) it has chosen its storage. The first two lock the page; the third only asks the Admin to finish the setup.
  const notEnabled = limits?.enabled === false;
  const needsStorage = storageChosen === false;
  const setupUnavailable = needsStorage && databaseSetupOff;
  const locked = notEnabled || setupUnavailable;
  const { isAdmin } = useAccess();

  const filtered = useMemo(
    () => collections.filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase())),
    [collections, search]
  );

  const filteredTrash = useMemo(
    () => trashCollections.filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase())),
    [trashCollections, search]
  );

  // Keep a valid selection: default to the first collection, and move on when the open one goes away.
  const activeId = selectedId && collections.some((c) => c.id === selectedId) ? selectedId : (filtered[0]?.id ?? null);
  const deleteTarget = collections.find((c) => c.id === deleteTargetId) ?? null;

  // The collection leaves the list only after the server confirms the delete. It used to vanish at once and, when the
  // server refused, silently come back on the next refresh with no explanation.
  function handleDeleteCollection(id: string) {
    setDeleteTargetId(null);
    setDeleteError(null);
    deleteCollection(id)
      .then(() => {
        setCollections((prev) => prev.filter((c) => c.id !== id));
        setMobileDetail(false);
        refreshTrash(); // it now shows up in the recycle bin
      })
      .catch((err: unknown) => {
        setDeleteError(
          t("agentStudio.knowledgeBase.deleteError", "Could not delete the collection. {reason}").replace("{reason}", errorReason(err))
        );
        refresh();
      });
  }

  function handleRestoreCollection(id: string) {
    setTrashError(null);
    restoreCollection(id)
      .then(() => {
        setTrashCollections((prev) => prev.filter((c) => c.id !== id));
        refresh(); // it is back in the working list
      })
      .catch((err: unknown) => {
        setTrashError(
          t("agentStudio.knowledgeBase.trash.restoreError", "Could not restore the collection. {reason}").replace("{reason}", errorReason(err))
        );
        refreshTrash();
      });
  }

  function handlePurgeCollection(id: string, name: string) {
    if (
      !window.confirm(
        t(
          "agentStudio.knowledgeBase.trash.purgeConfirm",
          '"{name}" will no longer be visible here. This can\'t be undone from this screen.'
        ).replace("{name}", name)
      )
    )
      return;
    setTrashError(null);
    purgeCollection(id)
      .then(() => setTrashCollections((prev) => prev.filter((c) => c.id !== id)))
      .catch((err: unknown) => {
        setTrashError(
          t("agentStudio.knowledgeBase.trash.purgeError", "Could not delete the collection. {reason}").replace("{reason}", errorReason(err))
        );
        refreshTrash();
      });
  }

  const showDetail = view === "active" && mobileDetail && activeId !== null;

  // One notice for the whole page, for the first layer that is not met. `blocked`: only Hi & Hello can resolve it.
  const notice = !limitsLoaded
    ? null
    : notEnabled
      ? {
          blocked: true,
          canConfigure: false,
          title: t("agentStudio.knowledgeBase.notice.inactiveTitle", "Knowledge Base is not activated"),
          body: t("agentStudio.knowledgeBase.notice.inactiveBody", "Contact Hi & Hello to activate it for your organization."),
        }
      : setupUnavailable
        ? {
            blocked: true,
            canConfigure: false,
            title: t("agentStudio.knowledgeBase.notice.lockedTitle", "Database configuration is unavailable"),
            body: t("agentStudio.knowledgeBase.notice.lockedBody", "Database Setup is not enabled for your organization. Contact Hi & Hello to enable it."),
          }
        : needsStorage
          ? {
              blocked: false,
              canConfigure: isAdmin,
              title: t("agentStudio.knowledgeBase.notice.setupTitle", "Database setup required"),
              body: isAdmin
                ? t("agentStudio.knowledgeBase.notice.setupBody", "Choose where your files are stored to start using the Knowledge Base.")
                : t("agentStudio.knowledgeBase.notice.setupBodyUser", "Ask your organization's Admin to complete Database Setup in Settings."),
            }
          : null;

  return (
    <>
      <AgentStudioPageHeader
        title={t("agentStudio.header.knowledgeBase.title", "Knowledge Base")}
        subtitle={t("agentStudio.header.knowledgeBase.subtitle", "Manage collections and documents in one workspace.")}
      />
      {notice && (
        <div
          role="status"
          className={cn(
            "mx-3 mt-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-[14px] border border-l-4 bg-white px-4 py-3 shadow-[0_2px_10px_rgba(19,43,32,0.06)] sm:mx-4",
            notice.blocked ? "border-[#e2e8f0] border-l-[#b45309]" : "border-[#e2e8f0] border-l-[#1d4ed8]"
          )}
        >
          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", notice.blocked ? "bg-[#fef3c7] text-[#b45309]" : "bg-[#dbeafe] text-[#1d4ed8]")}>
            {notice.blocked ? <Lock size={17} aria-hidden="true" /> : <Info size={18} aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1 basis-[240px]">
            <p className="text-[13.5px] font-semibold text-[#0f172a]">{notice.title}</p>
            <p className="mt-0.5 text-[13px] text-[#475569]">{notice.body}</p>
          </div>
          {notice.canConfigure && (
            <Link
              href="/settings?tab=database-setup"
              className="flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-[#1d4ed8] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#1e40af] max-sm:w-full max-sm:justify-center"
            >
              {t("agentStudio.knowledgeBase.notice.configureAction", "Configure database")} <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
      {!notEnabled && !needsStorage && limits && limits.maxNumberOfFiles !== null && (
        <p role="status" className="mx-3 mt-3 shrink-0 text-[12.5px] text-ink-muted sm:mx-4">
          {t("agentStudio.knowledgeBase.filesUsed", "{used} of {max} files used across all collections. Up to {mb} MB each.")
            .replace("{used}", String(limits.filesUsed))
            .replace("{max}", String(limits.maxNumberOfFiles))
            .replace("{mb}", String(limits.maxFileSizeMb))}
        </p>
      )}
      {deleteError && (
        <p role="alert" className="mx-3 mt-3 shrink-0 rounded-[12px] sm:mx-4 border border-[#ef4444]/30 bg-[#fff1f1] px-4 py-2.5 text-[13px] text-status-danger-text">
          {deleteError}
        </p>
      )}
      {trashError && (
        <p role="alert" className="mx-3 mt-3 shrink-0 rounded-[12px] sm:mx-4 border border-[#ef4444]/30 bg-[#fff1f1] px-4 py-2.5 text-[13px] text-status-danger-text">
          {trashError}
        </p>
      )}

      {/* `inert`: while locked, nothing in either panel can be clicked, focused or typed into. */}
      <div
        inert={locked}
        aria-disabled={locked}
        className={cn("flex min-h-0 flex-1 gap-4 p-4 max-lg:flex-col max-lg:gap-3 max-sm:p-3", locked && "select-none opacity-50 grayscale")}
      >
        {/* ---- collections ---- */}
        <aside
          className={cn(
            "glass-card flex w-full flex-col gap-3.5 overflow-hidden bg-[linear-gradient(180deg,rgba(222,245,234,0.9)_0%,rgba(250,254,252,0.85)_38%,rgba(240,250,245,0.9)_100%)] p-4 min-h-0 max-lg:flex-1 lg:max-h-full lg:w-[340px] lg:shrink-0 xl:w-[400px]",
            showDetail && "max-lg:hidden"
          )}
        >
          {/* soft mint waves behind the content */}
          <svg
            className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
            viewBox="0 0 400 700"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            <path d="M400 0V150C340 150 300 70 230 90C300 110 360 60 400 20Z" fill="#d6f1e3" opacity="0.7" />
            <path d="M400 250C340 270 300 330 230 350C300 330 360 280 400 270Z" fill="#d6f1e3" opacity="0.45" />
            <path d="M0 610C70 580 150 600 230 640C300 672 360 660 400 640V700H0Z" fill="#d6f1e3" opacity="0.55" />
          </svg>
          <div className={cn("flex items-center justify-between gap-3", slideClass)}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]">
                {view === "trash" ? (
                  <RecycleBinIcon variant="outline" size={22} className="text-accent-violet-500" />
                ) : (
                  <Layers size={22} className="text-accent-violet-500" />
                )}
              </span>
              <h2 className="truncate text-[24px] font-bold tracking-[-0.02em] text-ink">
                {view === "trash"
                  ? t("agentStudio.knowledgeBase.trash.title", "Recycle Bin")
                  : t("agentStudio.knowledgeBase.collections", "Collections")}
              </h2>
            </div>
            {view === "trash" ? (
              <button
                type="button"
                onClick={() => openView("active")}
                className="flex h-11 items-center gap-2 rounded-[14px] border border-accent-violet-500/55 bg-white/70 px-4 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:bg-white"
              >
                <ArrowLeft size={16} /> {t("agentStudio.knowledgeBase.collections", "Collections")}
              </button>
            ) : null}
          </div>

          {view !== "trash" && (
            <div className={cn("flex items-center gap-2.5", slideClass)} style={{ animationDelay: "40ms" }}>
              <ItemGate sub={KNOWLEDGE_SUB} item={ACTION_CAP.newCollection} className="flex min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setNewOpen(true)}
                  disabled={limits?.enabled === false}
                  className="flex h-12 w-full min-w-0 flex-1 items-center justify-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                >
                  <Plus size={16} /> {t("agentStudio.knowledgeBase.newCollection", "New Collection")}
                </button>
              </ItemGate>
              <button
                type="button"
                onClick={() => openView("trash")}
                title={t("agentStudio.knowledgeBase.trash.title", "Recycle Bin")}
                className="group/bin relative flex h-12 min-w-0 flex-1 items-center justify-center gap-2.5 rounded-[14px] border border-white bg-white/90 px-4 text-[13.5px] font-semibold text-ink shadow-[0_6px_18px_rgba(41,123,85,0.12),inset_0_1px_0_#fff] transition-all hover:-translate-y-px hover:bg-white"
              >
                <RecycleBinIcon variant="outline" size={30} className="shrink-0 text-accent-violet-500" />
                <span className="truncate">{t("agentStudio.knowledgeBase.trash.title", "Recycle Bin")}</span>
                {trashCollections.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-violet-500 px-1 text-[10px] font-bold text-white">
                    {trashCollections.length}
                  </span>
                )}
              </button>
            </div>
          )}

          <div className={cn("flex gap-2.5", slideClass)} style={{ animationDelay: "80ms" }}>
            <label className="glass-pill flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] px-3 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
              <Search size={16} className="shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("agentStudio.knowledgeBase.searchPlaceholder", "Search collections...")}
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
              />
            </label>
          </div>

          <ul
            className={cn("scrollbar-thin -mx-1 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto overscroll-contain px-1 py-1 [-webkit-overflow-scrolling:touch]", slideClass)}
            style={{ animationDelay: "120ms" }}
          >
            {view === "trash" ? (
              <>
                {trashLoading && (
                  <li>
                    <PageLoader size="md" label={t("common.loading", "Loading…")} />
                  </li>
                )}
                {!trashLoading && filteredTrash.length === 0 && (
                  <li className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-10 text-center">
                    <RecycleBinIcon className="text-ink-muted" size={30} />
                    <p className="text-sm text-ink-muted">
                      {t("agentStudio.knowledgeBase.trash.emptyState", "The recycle bin is empty.")}
                    </p>
                    {/* Phones do not show the side card that explains the bin, so the explanation lives here. */}
                    <p className="mt-1 max-w-[280px] text-xs text-ink-muted/80 lg:hidden">
                      {t(
                        "agentStudio.knowledgeBase.trash.body",
                        "Deleted collections land here. Restore one to bring it back exactly as it was, or delete it again to remove it from view for good."
                      )}
                    </p>
                  </li>
                )}
                {filteredTrash.map((c) => (
                  <li key={c.id} className="shrink-0">
                    <div className="flex items-center gap-3.5 rounded-2xl border border-white/80 bg-white/55 p-3">
                      <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]">
                        <Database size={21} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-bold text-ink">{c.name}</p>
                        <div className="mt-1 flex items-center gap-2.5 max-sm:flex-wrap max-sm:gap-y-1.5">
                          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted max-sm:whitespace-nowrap">
                            <Clock size={13} />
                            {c.documentCount} {c.documentCount === 1 ? t("agentStudio.knowledgeBase.document", "document") : t("agentStudio.knowledgeBase.documentsLower", "documents")}
                          </span>
                          {c.deletedAt && (
                            <span className="text-[12.5px] text-ink-muted">
                              {t("agentStudio.knowledgeBase.trash.deletedOn", "Deleted")} {fmtDate(c.deletedAt)}
                            </span>
                          )}
                        </div>
                      </div>
                      <ItemGate sub={KNOWLEDGE_SUB} item={ACTION_CAP.deleteCollection}>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleRestoreCollection(c.id)}
                            aria-label={t("agentStudio.knowledgeBase.trash.restore", "Restore")}
                            title={t("agentStudio.knowledgeBase.trash.restore", "Restore")}
                            className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/70"
                          >
                            <RotateCcw size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePurgeCollection(c.id, c.name)}
                            aria-label={t("agentStudio.knowledgeBase.trash.deleteForever", "Delete permanently")}
                            title={t("agentStudio.knowledgeBase.trash.deleteForever", "Delete permanently")}
                            className="flex h-9 w-9 items-center justify-center rounded-[10px] text-status-danger-text transition-colors hover:bg-status-danger-bg"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </ItemGate>
                    </div>
                  </li>
                ))}
              </>
            ) : (
              <>
                {loading && (
                  <li>
                    <PageLoader size="md" label={t("common.loading", "Loading…")} />
                  </li>
                )}
                {!loading && filtered.length === 0 && (
                  <li className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-10 text-center">
                    <CollectionsEmptyArt className="h-auto w-[150px]" />
                    <p className="text-[16px] font-bold text-ink">
                      {collections.length === 0
                        ? t("agentStudio.knowledgeBase.emptyNone", "No collections yet")
                        : t("agentStudio.knowledgeBase.emptyState", "No collections match these filters.")}
                    </p>
                    {collections.length === 0 && (
                      <p className="max-w-[260px] text-sm text-ink-muted">
                        {t("agentStudio.knowledgeBase.noneBody", "Create a collection to start adding documents for your agents.")}
                      </p>
                    )}
                  </li>
                )}
                {filtered.map((c) => {
                  const selected = c.id === activeId;
                  return (
                    <li key={c.id} className="shrink-0">
                      <div
                        role="button"
                        tabIndex={0}
                        aria-current={selected ? "true" : undefined}
                        onClick={() => {
                          setSelectedId(c.id);
                          setMobileDetail(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            setSelectedId(c.id);
                            setMobileDetail(true);
                          }
                        }}
                        className={cn(
                          "flex cursor-pointer items-center gap-3.5 rounded-2xl border p-3 transition-all duration-200",
                          selected
                            ? "border-accent-violet-500/45 bg-[linear-gradient(90deg,rgba(41,123,85,0.14),rgba(45,180,110,0.06))] shadow-[0_6px_18px_rgba(41,123,85,0.12)]"
                            : "border-white/80 bg-white/55 hover:-translate-y-px hover:bg-white/80"
                        )}
                      >
                        <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]">
                          <Database size={21} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-bold text-ink">{c.name}</p>
                          <div className="mt-1 flex items-center gap-2.5 max-sm:flex-wrap max-sm:gap-y-1.5">
                            <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted max-sm:whitespace-nowrap">
                              <Clock size={13} />
                              {c.documentCount} {c.documentCount === 1 ? t("agentStudio.knowledgeBase.document", "document") : t("agentStudio.knowledgeBase.documentsLower", "documents")}
                            </span>
                            <EmbeddingStatusPill status={c.embeddingStatus} />
                          </div>
                        </div>
                        <ItemGate sub={KNOWLEDGE_SUB} item={ACTION_CAP.deleteCollection}>
                          <RowMenu
                            label={t("agentStudio.knowledgeBase.moreOptions", "More options")}
                            deleteLabel={t("agentStudio.knowledgeBase.deleteCollection", "Delete collection")}
                            onDelete={() => setDeleteTargetId(c.id)}
                          />
                        </ItemGate>
                      </div>
                    </li>
                  );
                })}
              </>
            )}
          </ul>
        </aside>

        {/* ---- selected collection ---- */}
        {/* Phones show one pane at a time: the list until a collection is picked, then that collection (with a back button).
            So this pane stays hidden on a phone while no collection is open, empty list included, and the list takes the full height. */}
        <section className={cn("glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", (view === "trash" || !showDetail) && "max-lg:hidden")}>
          {view === "trash" ? (
            <div className={cn("flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center", slideClass)}>
              <span className="glass-tile flex h-16 w-16 items-center justify-center rounded-[20px]">
                <RecycleBinIcon size={34} className="text-accent-violet-500" />
              </span>
              <p className="text-[15px] font-semibold text-ink">{t("agentStudio.knowledgeBase.trash.title", "Recycle Bin")}</p>
              <p className="max-w-[320px] text-sm text-ink-muted">
                {t(
                  "agentStudio.knowledgeBase.trash.body",
                  "Deleted collections land here. Restore one to bring it back exactly as it was, or delete it again to remove it from view for good."
                )}
              </p>
            </div>
          ) : (
            <div className={cn("flex min-h-0 flex-1 flex-col", slideClass)}>
              {showDetail && (
                <button
                  type="button"
                  onClick={() => setMobileDetail(false)}
                  className="flex h-12 shrink-0 items-center gap-2 bg-[linear-gradient(90deg,#14583a,#1d7a52)] px-4 text-[14px] font-semibold text-white transition-[filter] hover:brightness-110 active:brightness-95 lg:hidden"
                >
                  <ArrowLeft size={18} /> {t("agentStudio.knowledgeBase.backToCollections", "Back to Collections")}
                </button>
              )}
              {activeId ? (
                <CollectionDetail
                  key={activeId}
                  collectionId={activeId}
                  limits={limits}
                  storageChosen={storageChosen}
                  onChanged={refresh}
                  onDelete={() => setDeleteTargetId(activeId)}
                />
              ) : loading ? (
                <PageLoader label={t("common.loading", "Loading…")} />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
                  <span className="glass-tile flex h-16 w-16 items-center justify-center rounded-[20px]">
                    <Database size={28} />
                  </span>
                  <p className="text-[15px] font-semibold text-ink">{t("agentStudio.knowledgeBase.noneTitle", "No collection selected")}</p>
                  <p className="max-w-[320px] text-sm text-ink-muted">
                    {t("agentStudio.knowledgeBase.noneBody", "Create a collection to start adding documents for your agents.")}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <NewCollectionModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={() => {
          setNewOpen(false);
          refresh();
        }}
      />

      <GlassDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTargetId(null)}
        icon={Trash2}
        width="max-w-[460px]"
        title={t("agentStudio.knowledgeBase.deleteCollection", "Delete collection")}
        subtitle={deleteTarget?.name}
        footer={
          <DialogFooter
            danger
            onCancel={() => setDeleteTargetId(null)}
            onConfirm={() => deleteTarget && handleDeleteCollection(deleteTarget.id)}
            confirmLabel={t("common.delete", "Delete")}
          />
        }
      >
        <p className="text-[14px] text-ink">
          {t("agentStudio.knowledgeBase.deleteConfirm", "Delete {name}?").replace("{name}", deleteTarget?.name || "")}
        </p>
        <RecycleBinNotice kind="kb" />
      </GlassDialog>
    </>
  );
}

function CollectionDetail({
  collectionId,
  limits,
  storageChosen,
  onChanged,
  onDelete,
}: {
  collectionId: string;
  limits: KnowledgeLimits | null;
  storageChosen: boolean | null | undefined;
  onChanged: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const { canEdit: canEditSub, canEditItem } = useAccess();
  const canEdit = canEditSub(KNOWLEDGE_SUB);
  // Upload documents and Delete documents are two buttons the platform can lower to View for the company.
  const canUpload = canEditItem(KNOWLEDGE_SUB, ACTION_CAP.uploadDocuments);
  const canDeleteDocs = canEditItem(KNOWLEDGE_SUB, ACTION_CAP.deleteDocuments);
  const [collection, setCollection] = useState<KnowledgeCollectionDetail | null>(null);
  const [queryOpen, setQueryOpen] = useState(false);
  const [uploading, setUploading] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mustChoose = storageChosen === false;
  // The platform's permission and limits (table sa_kb_details). The server enforces them; this only explains and saves a round trip.
  const notEnabled = limits?.enabled === false;
  const full = !!limits && limits.maxNumberOfFiles !== null && limits.filesUsed >= limits.maxNumberOfFiles;
  const uploadAllowed = canUpload && !mustChoose && !notEnabled && !full;
  const openPicker = () => {
    if (uploadAllowed) fileInputRef.current?.click();
  };

  const refresh = useCallback(() => {
    getCollection(collectionId)
      .then(setCollection)
      .catch(() => setCollection(null));
  }, [collectionId]);

  useEffect(refresh, [refresh]);

  async function handleFiles(files: FileList | null) {
    if (!uploadAllowed || !files || files.length === 0) return;
    setUploadError(null);
    for (const file of Array.from(files)) {
      if (limits && file.size > limits.maxFileSizeMb * 1024 * 1024) {
        setUploadError(
          t("agentStudio.knowledgeBase.detail.tooLarge", "{name} is larger than the {mb} MB limit.").replace("{name}", file.name).replace("{mb}", String(limits.maxFileSizeMb))
        );
        continue;
      }
      setUploading((prev) => [...prev, file.name]);
      try {
        await uploadDocument(collectionId, file);
      } catch (err: unknown) {
        // Say why (unsupported type, scanned PDF, too large, search service down) instead of only "failed".
        setUploadError(
          `${t("agentStudio.knowledgeBase.detail.uploadError", "Failed to index {name}.").replace("{name}", file.name)} ${errorReason(err)}`
        );
      } finally {
        setUploading((prev) => prev.filter((n) => n !== file.name));
      }
    }
    refresh();
    onChanged();
  }

  async function removeDocuments(ids: string[]) {
    if (!canDeleteDocs) return;
    await Promise.all(ids.map((id) => deleteDocument(id).catch(() => {})));
    setSelected(new Set());
    refresh();
    onChanged();
  }

  if (!collection) return <PageLoader label={t("common.loading", "Loading…")} />;

  const docs = collection.documents;
  const allSelected = docs.length > 0 && docs.every((d) => selected.has(d.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(docs.map((d) => d.id)));
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const checkboxCls = "h-[18px] w-[18px] cursor-pointer rounded-md accent-[#297b55]";

  // Built once, shown in one of two places in the header (see below).
  const rowMenu = (
    <ItemGate sub={KNOWLEDGE_SUB} item={ACTION_CAP.deleteCollection}>
      <RowMenu
        label={t("agentStudio.knowledgeBase.moreOptions", "More options")}
        deleteLabel={t("agentStudio.knowledgeBase.deleteCollection", "Delete collection")}
        onDelete={onDelete}
      />
    </ItemGate>
  );

  return (
    <>
      {/* collection header */}
      <header className="flex shrink-0 items-center gap-4 border-b border-accent-violet-500/10 px-6 py-5 max-md:flex-wrap max-md:items-start max-md:gap-3 max-md:px-4 max-md:py-4">
        <span className="glass-tile flex h-[68px] w-[68px] shrink-0 max-md:h-12 max-md:w-12 items-center justify-center rounded-[20px] shadow-[0_10px_24px_rgba(41,123,85,0.18),inset_0_1px_0_#fff]">
          <Database size={32} />
        </span>
        <div className="min-w-0 flex-1 max-md:basis-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="truncate font-display text-[24px] max-md:text-[20px] font-bold tracking-[-0.02em] text-ink">{collection.name}</h2>
            <EmbeddingStatusPill status={collection.embeddingStatus} />
          </div>
          <div className="mt-1.5 flex flex-col gap-1 text-[13.5px] text-ink-muted">
            <span className="flex items-center gap-2">
              <Clock size={15} />
              {docs.length} {t("agentStudio.knowledgeBase.detail.documentsCount", "documents")}
            </span>
            <span className="flex items-center gap-2">
              <Clock size={15} />
              {t("agentStudio.knowledgeBase.columns.lastSynced", "Last synced")} {fmtDate(collection.lastSyncedAt)}
            </span>
          </div>
        </div>
        {/* Phones: the ⋮ menu sits at the top right of the header, beside the name. */}
        <div className="-mr-2 self-start md:hidden">{rowMenu}</div>
        <button
          type="button"
          onClick={() => setQueryOpen(true)}
          className="flex h-11 items-center gap-2.5 rounded-[14px] border border-accent-violet-500/55 bg-white/70 px-5 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:bg-white max-md:basis-full max-md:justify-center"
        >
          <Search size={17} /> {t("agentStudio.knowledgeBase.detail.query", "Query")}
        </button>
        {/* Larger screens: the ⋮ menu stays after the Query button. */}
        <div className="hidden md:contents">{rowMenu}</div>
      </header>

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 max-md:p-3">
        {canEdit && full && !notEnabled && (
          <div role="status" className="flex shrink-0 items-start gap-3 rounded-[14px] border border-accent-violet-500/25 bg-accent-violet-500/[0.08] px-4 py-3 text-[13.5px] text-ink">
            <Database size={18} className="mt-0.5 shrink-0 text-accent-violet-600" aria-hidden="true" />
            <p>
              {t("agentStudio.knowledgeBase.limitReached", "Your organization has reached its limit of {max} files across all collections. Delete a file, or ask Hi & Hello to raise the limit.").replace(
                "{max}",
                String(limits?.maxNumberOfFiles ?? "")
              )}
            </p>
          </div>
        )}
        {canEdit && (<ItemGate sub={KNOWLEDGE_SUB} item={ACTION_CAP.uploadDocuments} className="flex shrink-0 flex-col">
        <input ref={fileInputRef} type="file" multiple accept={ACCEPTED_FILE_TYPES} className="hidden" onChange={(e) => handleFiles(e.target.files)} />

        {/* drop zone */}
        <div
          role="button"
          tabIndex={0}
          aria-disabled={!uploadAllowed}
          onClick={openPicker}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && openPicker()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[18px] border-[1.5px] border-dashed px-6 py-6 text-center transition-all duration-200 max-sm:px-4",
            !uploadAllowed && "cursor-not-allowed opacity-50",
            dragging
              ? "scale-[1.01] border-accent-violet-500 bg-accent-violet-500/10"
              : "border-accent-violet-500/35 bg-white/40 hover:border-accent-violet-500 hover:bg-accent-violet-500/[0.06]"
          )}
        >
          <UploadCloud size={30} strokeWidth={1.7} className="text-[#345746]" />
          <p className="text-[15px] font-semibold text-ink">
            {t("agentStudio.knowledgeBase.detail.dropHere", "Drop files here or")}{" "}
            <span className="text-accent-violet-600">{t("agentStudio.knowledgeBase.detail.browse", "browse")}</span>
          </p>
          <p className="text-[12.5px] text-ink-muted">
            {t("agentStudio.knowledgeBase.detail.uploadHint", "PDF, DOCX, TXT, MD, HTML, JSON, CSV, XLSX, XLS, PPTX — up to {mb} MB each").replace("{mb}", String(limits?.maxFileSizeMb ?? 20))}
          </p>
        </div>
        </ItemGate>)}
        {uploadError && <p className="shrink-0 text-[13px] text-status-danger-text">{uploadError}</p>}

        {/* bulk action bar */}
        {selected.size > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[14px] border border-accent-violet-500/25 bg-accent-violet-500/[0.08] px-4 py-2.5">
            <span className="text-[13.5px] font-medium text-accent-violet-600">
              {selected.size} {t("agentStudio.knowledgeBase.detail.selected", "selected")}
            </span>
            <button
              type="button"
              onClick={() => removeDocuments([...selected])}
              disabled={!canDeleteDocs}
              title={canDeleteDocs ? undefined : VIEW_ONLY_TIP}
              className="flex h-9 items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 rounded-[11px] border border-[#ef4444]/40 bg-white/70 px-3.5 max-md:h-10 text-[13px] font-semibold text-[#dc2626] transition-colors hover:bg-[#fff1f1]"
            >
              <Trash2 size={14} /> {t("agentStudio.knowledgeBase.detail.deleteSelected", "Delete selected")}
            </button>
          </div>
        )}

        {/* documents table */}
        <div className="flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-[18px] border border-white bg-white/55">
          <div className="grid shrink-0 grid-cols-[44px_minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_44px] items-center gap-2 bg-accent-violet-500/[0.07] px-4 py-3.5 max-md:grid-cols-[40px_minmax(0,1fr)] max-md:px-3 max-md:[&>*:nth-child(n+3)]:hidden text-[12px] font-bold uppercase tracking-[0.06em] text-[#345746]">
            {canEdit ? (
              <label className="flex h-10 w-10 items-center justify-center md:contents">
                <input type="checkbox" className={checkboxCls} checked={allSelected} onChange={toggleAll} disabled={docs.length === 0 || !canDeleteDocs} title={canDeleteDocs ? undefined : VIEW_ONLY_TIP} aria-label="Select all documents" />
              </label>
            ) : (
              <span />
            )}
            <span>{t("agentStudio.knowledgeBase.detail.columns.filename", "Filename")}</span>
            <span>{t("agentStudio.knowledgeBase.detail.columns.size", "Size")}</span>
            <span>{t("agentStudio.knowledgeBase.detail.columns.indexedStatus", "Indexed Status")}</span>
            <span>{t("agentStudio.knowledgeBase.detail.columns.updated", "Updated")}</span>
            <span />
          </div>

          {docs.length === 0 && uploading.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
              <span className="relative mb-1">
                <FileText size={56} strokeWidth={1.4} className="text-[#345746]/70" />
                <span className="absolute -bottom-1 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-accent text-white shadow-[0_4px_10px_rgba(41,123,85,0.4)]">
                  <Plus size={14} strokeWidth={3} />
                </span>
              </span>
              <p className="text-[18px] font-bold tracking-[-0.01em] text-ink">
                {t("agentStudio.knowledgeBase.detail.emptyTitle", "No documents yet")}
              </p>
              <p className="max-w-[360px] text-[13.5px] leading-relaxed text-ink-muted">
                {t("agentStudio.knowledgeBase.detail.emptyBody", "Upload files to add knowledge to this collection. Files will be processed and indexed automatically.")}
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={openPicker}
                  disabled={!uploadAllowed}
                  title={canUpload ? undefined : VIEW_ONLY_TIP}
                  className="mt-3 flex h-12 items-center gap-2.5 rounded-2xl border border-white/35 bg-gradient-accent px-7 text-[14.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Upload size={17} /> {t("agentStudio.knowledgeBase.detail.upload", "Upload documents")}
                </button>
              )}
            </div>
          ) : (
            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
              {uploading.map((filename) => (
                <div key={filename} className="grid grid-cols-[44px_minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_44px] items-center gap-2 border-b border-accent-violet-500/10 px-4 py-3 text-[13.5px] max-md:grid-cols-[40px_minmax(0,1fr)_40px] max-md:px-3">
                  <Spinner size={16} />
                  <span className="truncate text-ink">{filename}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 max-md:col-start-2 md:contents">
                    <span className="text-ink-muted">—</span>
                    <span className="text-xs font-semibold text-status-warning-text">{t("agentStudio.knowledgeBase.detail.indexing", "Indexing")}…</span>
                    <span className="text-ink-muted">{t("agentStudio.knowledgeBase.detail.justNow", "just now")}</span>
                  </span>
                  <span />
                </div>
              ))}
              {docs.map((d) => (
                <div
                  key={d.id}
                  className={cn(
                    "grid grid-cols-[44px_minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_44px] items-center gap-2 border-b border-accent-violet-500/10 px-4 py-3 text-[13.5px] transition-colors last:border-0 hover:bg-white/60 max-md:grid-cols-[40px_minmax(0,1fr)_40px] max-md:px-3",
                    selected.has(d.id) && "bg-accent-violet-500/[0.06]"
                  )}
                >
                  {canEdit ? (
                    <label className="flex h-10 w-10 items-center justify-center md:contents">
                      <input type="checkbox" className={checkboxCls} checked={selected.has(d.id)} onChange={() => toggleOne(d.id)} disabled={!canDeleteDocs} title={canDeleteDocs ? undefined : VIEW_ONLY_TIP} aria-label={`Select ${d.filename}`} />
                    </label>
                  ) : (
                    <span />
                  )}
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="glass-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]">
                      <FileText size={15} />
                    </span>
                    <span className="truncate font-medium text-ink">{d.filename}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 max-md:col-start-2 md:contents">
                  <span className="text-ink-muted">{d.sizeKb} KB</span>
                  <span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                        d.indexedStatus === "indexed" && "bg-status-success-bg text-status-success-text",
                        d.indexedStatus === "indexing" && "bg-status-warning-bg text-status-warning-text",
                        d.indexedStatus === "failed" && "bg-status-danger-bg text-status-danger-text"
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {t(`agentStudio.knowledgeBase.detail.status.${d.indexedStatus}`, d.indexedStatus)}
                    </span>
                  </span>
                  <span className="text-ink-muted">{fmtDate(d.updatedAt)}</span>
                  </span>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => removeDocuments([d.id])}
                      disabled={!canDeleteDocs}
                      aria-label={t("common.delete", "Delete")}
                      title={canDeleteDocs ? t("common.delete", "Delete") : VIEW_ONLY_TIP}
                      className="flex h-8 w-8 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text disabled:cursor-not-allowed disabled:opacity-50 max-md:col-start-3 max-md:row-start-1 max-md:h-10 max-md:w-10"
                    >
                      <Trash2 size={15} />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <TestRetrievalModal open={queryOpen} onClose={() => setQueryOpen(false)} collectionId={collectionId} />
    </>
  );
}
