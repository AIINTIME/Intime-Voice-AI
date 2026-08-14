"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Plus, Search, UploadCloud, FileText, Database } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/components/calls/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { EmbeddingStatusPill } from "@/components/agent-studio/badges";
import { knowledgeCollections, kbDocuments, mockRetrieval, type KnowledgeCollection } from "@/lib/agent-studio-data";
import { clients } from "@/lib/calls-data";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { NewCollectionModal, loadStoredCollections } from "@/components/agent-studio/new-collection-modal";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

export default function KnowledgeBasePage() {
  const [selected, setSelected] = useState<KnowledgeCollection | null>(null);

  return selected ? (
    <CollectionDetail collection={selected} onBack={() => setSelected(null)} />
  ) : (
    <CollectionList onOpen={setSelected} />
  );
}

function CollectionList({ onOpen }: { onOpen: (c: KnowledgeCollection) => void }) {
  const t = useT();
  const [clientFilter, setClientFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [storedCollections, setStoredCollections] = useState<KnowledgeCollection[]>([]);

  useEffect(() => {
    setStoredCollections(loadStoredCollections());
  }, []);

  const allCollections = useMemo(() => [...knowledgeCollections, ...storedCollections], [storedCollections]);

  const filtered = useMemo(() => {
    return allCollections.filter((c) => {
      if (clientFilter !== "all" && c.client !== clientFilter) return false;
      if (search && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [allCollections, clientFilter, search]);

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
          <PurpleButton onClick={() => setNewCollectionOpen(true)}>
            <Plus size={15} /> {t("agentStudio.knowledgeBase.newCollection", "New Collection")}
          </PurpleButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Database className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.knowledgeBase.emptyState", "No collections match these filters.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((c) => (
              <CollectionCard key={c.id} collection={c} onOpen={() => onOpen(c)} />
            ))}
          </div>
        )}
      </ContentRegion>

      <NewCollectionModal
        open={newCollectionOpen}
        onClose={() => setNewCollectionOpen(false)}
        onCreated={(collection) => setStoredCollections((prev) => [...prev, collection])}
      />
    </>
  );
}

function CollectionCard({ collection, onOpen }: { collection: KnowledgeCollection; onOpen: () => void }) {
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
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className="shrink-0 text-xs font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-300"
        >
          {t("agentStudio.knowledgeBase.open", "Open")}
        </button>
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

function CollectionDetail({ collection, onBack }: { collection: KnowledgeCollection; onBack: () => void }) {
  const t = useT();
  const docs = kbDocuments[collection.id] ?? [];
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ReturnType<typeof mockRetrieval>>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});

  function runQuery() {
    setResults(mockRetrieval(query));
  }

  function simulateUpload(filename: string) {
    setUploadProgress((p) => ({ ...p, [filename]: 0 }));
    const interval = setInterval(() => {
      setUploadProgress((p) => {
        const next = Math.min(100, (p[filename] ?? 0) + 20);
        if (next >= 100) clearInterval(interval);
        return { ...p, [filename]: next };
      });
    }, 300);
  }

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
        <div className="ml-auto flex items-center gap-2">
          <EmbeddingStatusPill status={collection.embeddingStatus} />
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{docs.length} {t("agentStudio.knowledgeBase.detail.documentsCount", "documents")}</span>
        </div>
      </ToolbarRow>

      <ContentRegion className="flex flex-col gap-6 p-6">
        {/* Test-retrieval panel — docked at the top of the same content region, not a separate tab */}
        <div className="rounded-2xl border border-accent-teal-200/60 bg-accent-teal-50/40 p-5 dark:border-accent-teal-500/20 dark:bg-accent-teal-500/[0.06]">
          <p className="mb-1 text-sm font-bold text-accent-teal-700 dark:text-accent-teal-300">{t("agentStudio.knowledgeBase.detail.testRetrieval", "Test Retrieval")}</p>
          <p className="mb-3 text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.knowledgeBase.detail.testRetrievalDescription",
              'Type a sample admissions question to see the top-k retrieved chunks and similarity scores — the debugging tool for "why did the agent get this fact wrong."'
            )}
          </p>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runQuery()}
                placeholder={t("agentStudio.knowledgeBase.detail.queryPlaceholder", "e.g. What is the application fee this year?")}
                className="w-full rounded-xl bg-white py-2 pl-8 pr-3 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              />
            </div>
            <button
              onClick={runQuery}
              className="rounded-xl bg-accent-teal-500 px-4 py-2 text-sm font-medium text-white hover:brightness-95"
            >
              {t("agentStudio.knowledgeBase.detail.query", "Query")}
            </button>
          </div>

          {results.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              {results.map((r) => (
                <div key={r.id} className="rounded-xl bg-white p-3 shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-ink-muted dark:text-ink-dark-muted">{r.source}</span>
                    <span className="rounded-full bg-accent-teal-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-teal-700 dark:bg-accent-teal-500/20 dark:text-accent-teal-300">
                      {t("agentStudio.knowledgeBase.detail.score", "score")} {r.score.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-sm text-ink dark:text-ink-dark">{r.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upload widget */}
        <label
          onClick={() => simulateUpload(`upload-${Date.now()}.pdf`)}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink/15 bg-white/50 px-6 py-8 text-center hover:border-accent-purple-400 dark:border-white/15 dark:bg-white/[0.02]"
        >
          <UploadCloud size={24} className="text-ink-muted dark:text-ink-dark-muted" />
          <p className="text-sm font-medium text-ink dark:text-ink-dark">{t("agentStudio.knowledgeBase.detail.dragDrop", "Drag & drop files, or click to browse")}</p>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.knowledgeBase.detail.uploadHint", "PDF, DOCX, XLSX up to 25MB — indexing progress shown inline below")}</p>
        </label>

        {/* Document table with inline per-file indexing progress */}
        <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
                <th className="w-[40%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.filename", "Filename")}</th>
                <th className="w-[15%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.size", "Size")}</th>
                <th className="w-[25%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.indexedStatus", "Indexed Status")}</th>
                <th className="w-[20%] px-4 py-3">{t("agentStudio.knowledgeBase.detail.columns.updated", "Updated")}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(uploadProgress).map(([filename, pct]) => (
                <tr key={filename} className="border-b border-ink/10 dark:border-white/10">
                  <td className="truncate px-4 py-3 text-ink dark:text-ink-dark">
                    <span className="flex items-center gap-2">
                      <FileText size={14} className="text-ink-muted dark:text-ink-dark-muted" />
                      {filename}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">—</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 rounded-full bg-ink/10 dark:bg-white/10">
                        <div
                          className={cn("h-full rounded-full bg-accent-purple-500 transition-all", pct >= 100 && "bg-status-success")}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
                        {pct >= 100 ? t("agentStudio.knowledgeBase.detail.indexed", "Indexed") : `${t("agentStudio.knowledgeBase.detail.indexing", "Indexing")} ${pct}%`}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.knowledgeBase.detail.justNow", "just now")}</td>
                </tr>
              ))}
              {docs.map((d) => (
                <tr key={d.id} className="border-b border-ink/10 last:border-0 dark:border-white/10">
                  <td className="truncate px-4 py-3 text-ink dark:text-ink-dark">
                    <span className="flex items-center gap-2">
                      <FileText size={14} className="text-ink-muted dark:text-ink-dark-muted" />
                      {d.filename}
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ContentRegion>
    </>
  );
}
