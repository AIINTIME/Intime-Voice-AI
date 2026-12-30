"use client";

import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { TealButton } from "@/features/agent-studio/components/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";
import { errorReason, getKnowledgeSchema, retrieveChunks, retrieveStructured, type RetrievedChunk } from "@/features/agent-studio/api/knowledge";

/**
 * On-demand Test Retrieval. This used to be a permanently-mounted panel at the top of the
 * collection detail page; it was costing the document list most of its vertical space for a tool
 * that only gets used occasionally. The retrieval call itself (`retrieveChunks`) is unchanged —
 * only where it is rendered moved.
 */
export function TestRetrievalModal({
  open,
  onClose,
  collectionId,
}: {
  open: boolean;
  onClose: () => void;
  collectionId: string;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"semantic" | "structured" | "combined">("semantic");
  const [filters, setFilters] = useState("{}");
  const [fields, setFields] = useState<string[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let current = true;
    getKnowledgeSchema(collectionId).then((result) => {
      if (current) setFields(result.fields);
    }).catch(() => {
      if (current) setFields(null);
    });
    return () => { current = false; };
  }, [open, collectionId]);
  const [results, setResults] = useState<RetrievedChunk[]>([]);
  const [querying, setQuerying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Distinguishes "not searched yet" from "searched and found nothing" — without it, an empty
  // result set and a freshly-opened modal would render identically.
  const [hasRun, setHasRun] = useState(false);

  const close = () => {
    setQuery("");
    setMode("semantic");
    setFilters("{}");
    setResults([]);
    setError(null);
    setHasRun(false);
    onClose();
  };

  const canRun = !querying && (mode === "structured" || query.trim().length > 0) && (mode === "semantic" || filters.trim().length > 0);

  async function runQuery() {
    if (!canRun) return;
    setQuerying(true);
    setError(null);
    try {
      let found;
      if (mode === "semantic") {
        found = await retrieveChunks(collectionId, query);
      } else {
        const parsed: unknown = JSON.parse(filters);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Filters must be a JSON object.");
        found = await retrieveStructured(collectionId, { mode, query, filters: parsed as Record<string, unknown> });
      }
      const { results } = found;
      setResults(results);
    } catch (err: unknown) {
      setResults([]);
      setError(`${t("agentStudio.knowledgeBase.detail.queryError", "Retrieval failed.")} ${errorReason(err)}`);
    } finally {
      setQuerying(false);
      setHasRun(true);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      width="max-w-[900px]"
      title={t("agentStudio.knowledgeBase.detail.testRetrieval", "Test Retrieval")}
      subtitle={t(
        "agentStudio.knowledgeBase.detail.testRetrievalDescription",
        "Test the knowledge base by entering a sample question and reviewing the retrieved chunks and similarity scores."
      )}
      footer={
        <>
          <button
            onClick={close}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink max-sm:h-11 max-sm:flex-1"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <TealButton disabled={!canRun} onClick={runQuery} className="max-sm:h-11 max-sm:flex-1 max-sm:justify-center">
            {querying && <Loader2 size={14} className="animate-spin" />}
            {t("agentStudio.knowledgeBase.detail.runQuery", "Run Query")}
          </TealButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {fields !== null && <label className="flex items-center gap-2 text-sm text-ink">
          Retrieval mode
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="rounded-lg border border-accent-violet-500/25 bg-white px-2 py-1">
            <option value="semantic">Semantic</option>
            <option value="structured">Exact fields</option>
            <option value="combined">Exact fields + semantic ranking</option>
          </select>
        </label>}
        {mode !== "structured" && <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runQuery()}
            placeholder={t("agentStudio.knowledgeBase.detail.queryPlaceholder", "e.g. What is the application fee this year?")}
            className="w-full py-2.5 pl-8 pr-3 text-sm text-ink outline-none placeholder:text-ink-muted focus:ring-2 focus:ring-accent-violet-500/40 rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
            autoFocus
          />
        </div>}
        {mode !== "semantic" && <div className="flex flex-col gap-1">
          <label htmlFor="kb-filters" className="text-xs font-semibold text-ink">Filters (JSON)</label>
          <textarea id="kb-filters" value={filters} onChange={(e) => setFilters(e.target.value)} rows={3}
            className="rounded-xl border border-accent-violet-500/25 bg-white p-3 font-mono text-xs text-ink" />
          <p className="text-xs text-ink-muted">Available fields: {fields?.length ? fields.slice(0, 30).join(", ") : "none"}{fields && fields.length > 30 ? " …" : ""}</p>
          {fields && fields.length > 30 && <details className="text-xs text-ink-muted">
            <summary className="cursor-pointer">Show all {fields.length} fields</summary>
            <p className="mt-1 break-words">{fields.join(", ")}</p>
          </details>}
        </div>}

        {error && <p className="break-words text-xs text-status-danger-text">{error}</p>}

        {querying && (
          <p className="flex items-center gap-2 py-6 text-sm text-ink-muted">
            <Loader2 size={14} className="animate-spin" />
            {t("agentStudio.knowledgeBase.detail.searching", "Searching knowledge base…")}
          </p>
        )}

        {!querying && !error && hasRun && results.length === 0 && (
          <p className="py-6 text-center text-sm text-ink-muted">
            {mode === "semantic" ? t("agentStudio.knowledgeBase.detail.noResults", "No relevant chunks were found for this query.") : "No matching structured record."}
          </p>
        )}

        {!querying && results.length > 0 && (
          <div className="flex flex-col gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
              {t("agentStudio.knowledgeBase.detail.retrievedResults", "Retrieved Results")}
            </p>
            {results.map((r, i) => (
              <div key={r.id} className="rounded-xl bg-base p-3 shadow-neu-raised-sm">
                <div className="mb-1.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">
                      {t("agentStudio.knowledgeBase.detail.result", "Result")} {i + 1}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">{r.source}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-accent-violet-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-violet-700">
                    {mode === "structured" || r.scoreType === "exact" ? "exact match" : `${t("agentStudio.knowledgeBase.detail.score", "score")} ${r.score.toFixed(2)}`}
                  </span>
                </div>
                {r.fields ? <pre className="whitespace-pre-wrap break-words text-xs text-ink">{JSON.stringify(r.fields, null, 2)}{r.parent ? `\nParent: ${JSON.stringify(r.parent, null, 2)}` : ""}{r.sheet ? `\nSheet: ${r.sheet}` : ""}{r.rowNumber ? `\nRow: ${r.rowNumber}` : ""}</pre> : <p className="break-words text-sm text-ink">{r.text}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
