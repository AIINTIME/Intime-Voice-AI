"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { TealButton } from "@/features/agent-studio/components/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";
import { retrieveChunks, type RetrievedChunk } from "@/features/agent-studio/api/knowledge";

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
  const [results, setResults] = useState<RetrievedChunk[]>([]);
  const [querying, setQuerying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Distinguishes "not searched yet" from "searched and found nothing" — without it, an empty
  // result set and a freshly-opened modal would render identically.
  const [hasRun, setHasRun] = useState(false);

  const close = () => {
    setQuery("");
    setResults([]);
    setError(null);
    setHasRun(false);
    onClose();
  };

  const canRun = query.trim().length > 0 && !querying;

  async function runQuery() {
    if (!canRun) return;
    setQuerying(true);
    setError(null);
    try {
      const { results } = await retrieveChunks(collectionId, query);
      setResults(results);
    } catch {
      setResults([]);
      setError(t("agentStudio.knowledgeBase.detail.queryError", "Retrieval failed — is an embeddings provider configured?"));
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
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <TealButton disabled={!canRun} onClick={runQuery}>
            {querying && <Loader2 size={14} className="animate-spin" />}
            {t("agentStudio.knowledgeBase.detail.runQuery", "Run Query")}
          </TealButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runQuery()}
            placeholder={t("agentStudio.knowledgeBase.detail.queryPlaceholder", "e.g. What is the application fee this year?")}
            className="w-full py-2.5 pl-8 pr-3 text-sm text-ink outline-none placeholder:text-ink-muted focus:ring-2 focus:ring-accent-violet-500/40 dark:text-ink-dark dark:placeholder:text-ink-dark-muted rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
            autoFocus
          />
        </div>

        {error && <p className="text-xs text-status-danger-text dark:text-status-danger">{error}</p>}

        {querying && (
          <p className="flex items-center gap-2 py-6 text-sm text-ink-muted dark:text-ink-dark-muted">
            <Loader2 size={14} className="animate-spin" />
            {t("agentStudio.knowledgeBase.detail.searching", "Searching knowledge base…")}
          </p>
        )}

        {!querying && !error && hasRun && results.length === 0 && (
          <p className="py-6 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.knowledgeBase.detail.noResults", "No relevant chunks were found for this query.")}
          </p>
        )}

        {!querying && results.length > 0 && (
          <div className="flex flex-col gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
              {t("agentStudio.knowledgeBase.detail.retrievedResults", "Retrieved Results")}
            </p>
            {results.map((r, i) => (
              <div key={r.id} className="rounded-xl bg-base p-3 shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark">
                <div className="mb-1.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink dark:text-ink-dark">
                      {t("agentStudio.knowledgeBase.detail.result", "Result")} {i + 1}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted dark:text-ink-dark-muted">{r.source}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-accent-violet-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-violet-700 dark:bg-accent-violet-500/20 dark:text-accent-violet-300">
                    {t("agentStudio.knowledgeBase.detail.score", "score")} {r.score.toFixed(2)}
                  </span>
                </div>
                <p className="text-sm text-ink dark:text-ink-dark">{r.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
