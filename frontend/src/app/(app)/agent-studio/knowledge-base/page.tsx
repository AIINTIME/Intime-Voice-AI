"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Plus, Search, UploadCloud, FileText, Database, Trash2, Loader2 } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/features/calls/components/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { EmbeddingStatusPill } from "@/features/agent-studio/components/badges";
import {
  listCollections,
  getCollection,
  deleteCollection,
  deleteDocument,
  uploadDocument,
  type KnowledgeCollectionRecord,
  type KnowledgeCollectionDetail,
} from "@/features/agent-studio/api/knowledge";
import { clients } from "@/features/calls/data/calls";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { NewCollectionModal } from "@/features/agent-studio/components/new-collection-modal";
import { TestRetrievalModal } from "@/features/agent-studio/components/test-retrieval-modal";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

export default function KnowledgeBasePage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return selectedId ? (
    <CollectionDetail collectionId={selectedId} onBack={() => setSelectedId(null)} />
  ) : (
    <CollectionList onOpen={setSelectedId} />
  );
}

function CollectionList({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useT();
  const [clientFilter, setClientFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [collections, setCollections] = useState<KnowledgeCollectionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = () => {
    setLoading(true);
    listCollections(clientFilter !== "all" ? clientFilter : undefined)
      .then((res) => setCollections(res.collections))
      .catch(() => setCollections([]))
      .finally(() => setLoading(false));
  };

  useEffect(refresh, [clientFilter]);

  function handleDeleteCollection(id: string) {
    setCollections((prev) => prev.filter((c) => c.id !== id));
    deleteCollection(id).catch(() => refresh());
  }

  const filtered = useMemo(() => {
    return collections.filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase()));
  }, [collections, search]);

  return (
    <>
      <AgentStudioPageHeader title={t("agentStudio.knowledgeBase.title", "Knowledge Base")} />

      <ToolbarRow>
        <ToolbarSelect
          value={clientFilter}
          onChange={setClientFilter}
          options={[{ label: t("agentStudio.knowledgeBase.allClients", "All Clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <ToolbarSearch value={search} onChange={setSearch} placeholder={t("agentStudio.knowledgeBase.searchPlaceholder", "Search collections…")} />
        <div className="ml-auto">
          <BlueButton onClick={() => setNewCollectionOpen(true)}>
            <Plus size={15} /> {t("agentStudio.knowledgeBase.newCollection", "New Collection")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("common.loading", "Loading…")}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Database className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.knowledgeBase.emptyState", "No collections match these filters.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((c) => (
              <CollectionCard
                key={c.id}
                collection={c}
                onOpen={() => onOpen(c.id)}
                onDelete={() => handleDeleteCollection(c.id)}
              />
            ))}
          </div>
        )}
      </ContentRegion>

      <NewCollectionModal
        open={newCollectionOpen}
        onClose={() => setNewCollectionOpen(false)}
        onCreated={() => {
          setNewCollectionOpen(false);
          refresh();
        }}
      />
    </>
  );
}

function CollectionCard({
  collection,
  onOpen,
  onDelete,
}: {
  collection: KnowledgeCollectionRecord;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  return (
    <GlassCard className="flex cursor-pointer flex-col gap-3 p-5" onClick={onOpen}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-purple-50 dark:bg-accent-purple-500/10">
            <Database size={18} className="text-accent-purple-600 dark:text-accent-purple-300" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold text-ink dark:text-ink-dark">{collection.name}</p>
            <p className="truncate text-xs text-ink-muted dark:text-ink-dark-muted">{collection.client}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            className="text-xs font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-300"
          >
            {t("agentStudio.knowledgeBase.open", "Open")}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/15 dark:hover:text-status-danger"
            aria-label={t("agentStudio.knowledgeBase.deleteCollection", "Delete collection")}
            title={t("agentStudio.knowledgeBase.deleteCollection", "Delete collection")}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <EmbeddingStatusPill status={collection.embeddingStatus} />
        <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {collection.documentCount} {t("agentStudio.knowledgeBase.columns.documents", "Documents")}
        </span>
      </div>

      <p className="mt-auto border-t border-ink/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
        {t("agentStudio.knowledgeBase.columns.lastSynced", "Last Synced")} {fmtDate(collection.lastSyncedAt)}
      </p>
    </GlassCard>
  );
}

function CollectionDetail({ collectionId, onBack }: { collectionId: string; onBack: () => void }) {
  const t = useT();
  const [collection, setCollection] = useState<KnowledgeCollectionDetail | null>(null);
  const [queryOpen, setQueryOpen] = useState(false);
  const [uploading, setUploading] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    getCollection(collectionId)
      .then(setCollection)
      .catch(() => setCollection(null));
  };

  useEffect(refresh, [collectionId]);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadError(null);
    for (const file of Array.from(files)) {
      setUploading((prev) => [...prev, file.name]);
      try {
        await uploadDocument(collectionId, file);
      } catch {
        setUploadError(t("agentStudio.knowledgeBase.detail.uploadError", "Failed to index {name}.").replace("{name}", file.name));
      } finally {
        setUploading((prev) => prev.filter((n) => n !== file.name));
      }
    }
    refresh();
  }

  async function removeDocument(documentId: string) {
    await deleteDocument(documentId).catch(() => {});
    refresh();
  }

  if (!collection) return null;

  return (
    <>
      <AgentStudioPageHeader title={collection.name} subtitle={`Agent Studio · ${collection.client}`} />

      <ToolbarRow>
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
        >
          <ArrowLeft size={15} /> {t("agentStudio.knowledgeBase.detail.backToCollections", "Back to Collections")}
        </button>
        <div className="ml-auto flex items-center gap-3">
          <EmbeddingStatusPill status={collection.embeddingStatus} />
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {collection.documents.length} {t("agentStudio.knowledgeBase.detail.documentsCount", "documents")}
          </span>
          {/* Secondary utility, not a primary CTA — the page's job is managing documents, and
              retrieval testing is occasional. Deliberately understated next to the status pill. */}
          <button
            onClick={() => setQueryOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-accent-teal-500/40 bg-accent-teal-50 px-3 py-1.5 text-xs font-medium text-accent-teal-700 transition-colors duration-200 ease-soft hover:bg-accent-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-teal-500/50 dark:border-accent-teal-400/25 dark:bg-accent-teal-500/[0.12] dark:text-accent-teal-300 dark:hover:bg-accent-teal-500/[0.2]"
          >
            <Search size={13} /> {t("agentStudio.knowledgeBase.detail.query", "Query")}
          </button>
        </div>
      </ToolbarRow>

      {/* Flex column rather than a scrolling stack: the upload zone keeps its content height and
          the document table takes every remaining pixel, so the visible row count follows the
          viewport instead of a hardcoded max-height. */}
      <ContentRegion className="flex flex-col gap-4 p-6">
        {/* Upload widget */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <label
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFiles(e.dataTransfer.files);
          }}
          className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink/15 bg-white/50 px-6 py-6 text-center hover:border-accent-purple-400 dark:border-white/15 dark:bg-white/[0.02]"
        >
          <UploadCloud size={24} className="text-ink-muted dark:text-ink-dark-muted" />
          <p className="text-sm font-medium text-ink dark:text-ink-dark">{t("agentStudio.knowledgeBase.detail.dragDrop", "Drag & drop files, or click to browse")}</p>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.knowledgeBase.detail.uploadHint", "PDF, DOCX, TXT — real extraction, chunking, and embedding on upload")}</p>
        </label>
        {uploadError && <p className="shrink-0 text-xs text-status-danger-text dark:text-status-danger">{uploadError}</p>}

        {/* Document table — takes all remaining height (min-h-0 so it can shrink below its content
            and scroll rather than pushing the page). Header stays pinned while the rows move; it
            needs an opaque background and a box-shadow divider (a border on a sticky cell drops
            out under border-collapse) so rows don't bleed through it. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
          <div className="scrollbar-visible min-h-0 flex-1 overflow-y-scroll">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted [&>th]:sticky [&>th]:top-0 [&>th]:z-10 [&>th]:bg-[#F1F2F5] [&>th]:shadow-[inset_0_-1px_0_rgba(15,18,32,0.10)] dark:[&>th]:bg-[#0E0F15] dark:[&>th]:shadow-[inset_0_-1px_0_rgba(255,255,255,0.10)]">
                  <th className="w-[35%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.filename", "Filename")}</th>
                  <th className="w-[15%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.size", "Size")}</th>
                  <th className="w-[25%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.indexedStatus", "Indexed Status")}</th>
                  <th className="w-[17%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.updated", "Updated")}</th>
                  <th className="w-[8%] px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {uploading.map((filename) => (
                  <tr key={filename} className="border-b border-ink/10 dark:border-white/10">
                    <td className="truncate px-4 py-3 text-ink dark:text-ink-dark">
                      <span className="flex items-center gap-2">
                        <Loader2 size={14} className="animate-spin text-ink-muted dark:text-ink-dark-muted" />
                        {filename}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">—</td>
                    <td className="px-4 py-3 text-xs font-medium text-status-warning-text dark:text-status-warning">
                      {t("agentStudio.knowledgeBase.detail.indexing", "Indexing")}…
                    </td>
                    <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.knowledgeBase.detail.justNow", "just now")}</td>
                    <td className="px-4 py-3" />
                  </tr>
                ))}
                {collection.documents.map((d) => (
                  <tr key={d.id} className="border-b border-ink/10 last:border-0 dark:border-white/10">
                    <td className="truncate px-4 py-3 text-ink dark:text-ink-dark">
                      <span className="flex items-center gap-2">
                        <FileText size={14} className="shrink-0 text-ink-muted dark:text-ink-dark-muted" />
                        <span className="truncate">{d.filename}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{d.sizeKb} KB</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "text-xs font-medium",
                          d.indexedStatus === "indexed" && "text-status-success-text dark:text-status-success",
                          d.indexedStatus === "indexing" && "text-status-warning-text dark:text-status-warning",
                          d.indexedStatus === "failed" && "text-status-danger-text dark:text-status-danger"
                        )}
                      >
                        {t(`agentStudio.knowledgeBase.detail.status.${d.indexedStatus}`, d.indexedStatus)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{fmtDate(d.updatedAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => removeDocument(d.id)}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </ContentRegion>

      <TestRetrievalModal open={queryOpen} onClose={() => setQueryOpen(false)} collectionId={collectionId} />
    </>
  );
}
