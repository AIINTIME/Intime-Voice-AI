"use client";

import { useEffect, useState } from "react";
import { BookOpen, Search, Loader2 } from "lucide-react";
import { listCollections, retrieveChunks, type KnowledgeCollectionRecord, type RetrievedChunk } from "@/features/agent-studio/api/knowledge";
import { attachKnowledgeCollection, detachKnowledgeCollection, listAgentKnowledgeCollections } from "@/features/agent-studio/api/agents";
import { Field, LabeledSelect, NumberField, RepeatableList, SectionHeading, SectionHint, SliderField, TextAreaField } from "./shared";
import { PRERUN_MESSAGE_OPTIONS } from "./mcp-servers-section";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord, KbToolConfig } from "@/features/agent-studio/api/agents";

function newTool(): KbToolConfig {
  return {
    collectionId: "",
    toolDescription: "Search the knowledge base for relevant information",
    messageBeforeToolRuns: "",
    resultsPerSearch: 5,
    semanticWeight: 1.0,
    keywordWeight: 1.0,
    enabled: true,
  };
}

export function KnowledgeTab({
  agentId,
  agent,
  onChange,
}: {
  agentId: string;
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [collections, setCollections] = useState<KnowledgeCollectionRecord[]>([]);
  const [attached, setAttached] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RetrievedChunk[]>([]);
  const [querying, setQuerying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tools = agent.kbTools ?? [];

  useEffect(() => {
    listCollections()
      .then((res) => setCollections(res.collections))
      .catch(() => setCollections([]));
    if (agentId) {
      listAgentKnowledgeCollections(agentId)
        .then(setAttached)
        .catch(() => setAttached([]));
    }
  }, [agentId]);

  /** The join table — not `kbTools` — is what a live call retrieves against
   *  (conversation_turn.py::_retrieve_kb_context), so selecting a collection here has to
   *  attach it server-side too, or retrieval would silently never fire on real calls. */
  function syncAttachment(previousId: string, nextId: string) {
    if (previousId === nextId) return;

    if (previousId && !tools.some((tool) => tool.collectionId === previousId && tool.collectionId !== nextId)) {
      setAttached((p) => p.filter((x) => x !== previousId));
      detachKnowledgeCollection(agentId, previousId).catch(() => setAttached((p) => [...p, previousId]));
    }
    if (nextId && !attached.includes(nextId)) {
      setAttached((p) => [...p, nextId]);
      attachKnowledgeCollection(agentId, nextId).catch(() => setAttached((p) => p.filter((x) => x !== nextId)));
    }
  }

  function setTools(next: KbToolConfig[]) {
    // Detach anything whose card was just removed.
    for (const tool of tools) {
      if (tool.collectionId && !next.some((n) => n.collectionId === tool.collectionId)) {
        syncAttachment(tool.collectionId, "");
      }
    }
    onChange({ kbTools: next });
  }

  async function runQuery() {
    if (!query.trim() || attached.length === 0) return;
    setQuerying(true);
    setError(null);
    try {
      // This panel queries only the first attached collection for a quick sanity check.
      // A live call fans out across every attached collection (see conversation_turn.py's
      // _retrieve_kb_context) — this preview just doesn't bother replicating that fan-out.
      const { results } = await retrieveChunks(attached[0], query);
      setResults(results);
    } catch {
      setError(t("agentStudio.builder.tabs.knowledge.queryError", "Retrieval failed."));
    } finally {
      setQuerying(false);
    }
  }

  const collectionOptions = [
    { value: "", label: t("agentStudio.builder.tabs.knowledge.selectCollection", "Select a knowledge base…") },
    ...collections.map((c) => ({ value: c.id, label: `${c.name} (${c.documentCount} docs)` })),
  ];

  return (
    <>
      <SectionHeading icon={BookOpen}>
        {t("agentStudio.builder.tabs.knowledge.sectionTitle", "Knowledge Base Tools")}
      </SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.knowledge.description",
          "Give your agent the ability to search knowledge bases during conversations for accurate, grounded responses."
        )}
      </SectionHint>

      {/* The tool list on the left and Test Retrieval on the right once the panel is wide enough (see .tools-grid in globals.css). */}
      <div className="tools-grid">
        <div className="flex min-w-0 flex-col gap-5">
          {collections.length === 0 && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t(
                "agentStudio.builder.tabs.knowledge.noCollections",
                "No knowledge collections yet — create one on the Knowledge Base page."
              )}
            </p>
          )}

          <RepeatableList<KbToolConfig>
            items={tools}
            onChange={setTools}
            makeNew={newTool}
            addLabel={t("agentStudio.builder.tabs.knowledge.addTool", "Add Knowledge Base Tool")}
            emptyIcon={BookOpen}
            emptyTitle={t("agentStudio.builder.tabs.knowledge.emptyTitle", "No knowledge base tools")}
            emptyBody={t(
              "agentStudio.builder.tabs.knowledge.emptyBody",
              "Add a tool so the agent can search a collection mid-conversation instead of guessing."
            )}
            itemTitle={(tool) =>
              collections.find((c) => c.id === tool.collectionId)?.name ??
              t("agentStudio.builder.tabs.knowledge.knowledgeBaseSearch", "Knowledge Base Search")
            }
            renderItem={(tool, update) => (
              <>
                <Field label={t("agentStudio.builder.tabs.knowledge.knowledgeBase", "Knowledge Base")}>
                  <LabeledSelect
                    value={tool.collectionId}
                    onChange={(v) => {
                      syncAttachment(tool.collectionId, v);
                      update({ collectionId: v });
                    }}
                    options={collectionOptions}
                  />
                </Field>

                <TextAreaField
                  label={t("agentStudio.builder.tabs.knowledge.toolDescription", "Tool Description")}
                  value={tool.toolDescription}
                  onChange={(v) => update({ toolDescription: v })}
                  rows={2}
                  hint={t(
                    "agentStudio.builder.tabs.knowledge.toolDescriptionHint",
                    "This description helps the LLM decide when to search this knowledge base."
                  )}
                />

                <Field
                  label={t("agentStudio.builder.tabs.tools.messageBeforeToolRuns", "Message before tool runs")}
                  hint={t(
                    "agentStudio.builder.tabs.knowledge.messageHint",
                    "Spoken automatically before searching — no need to put this in the system prompt."
                  )}
                >
                  <LabeledSelect
                    value={tool.messageBeforeToolRuns}
                    onChange={(v) => update({ messageBeforeToolRuns: v })}
                    options={PRERUN_MESSAGE_OPTIONS}
                  />
                </Field>

                <NumberField
                  label={t("agentStudio.builder.tabs.knowledge.resultsPerSearch", "Results per search")}
                  value={tool.resultsPerSearch}
                  onChange={(v) => update({ resultsPerSearch: v })}
                  min={1}
                  max={20}
                  step={1}
                  hint={t(
                    "agentStudio.builder.tabs.knowledge.resultsPerSearchHint",
                    "How many chunks to pull into context per search. More costs latency."
                  )}
                />

                <SliderField
                  label={t("agentStudio.builder.tabs.knowledge.semanticWeight", "Semantic weight")}
                  value={tool.semanticWeight}
                  onChange={(v) => update({ semanticWeight: v })}
                  min={0}
                  max={1}
                  step={0.1}
                />
                <SliderField
                  label={t("agentStudio.builder.tabs.knowledge.keywordWeight", "Keyword weight")}
                  value={tool.keywordWeight}
                  onChange={(v) => update({ keywordWeight: v })}
                  min={0}
                  max={1}
                  step={0.1}
                />

                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                  <input
                    type="checkbox"
                    checked={tool.enabled}
                    onChange={(e) => update({ enabled: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-accent-violet-500"
                  />
                  {t("agentStudio.builder.tabs.knowledge.enabled", "Enabled — the agent may search this collection")}
                </label>
              </>
            )}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.knowledge.testRetrieval", "Test Retrieval — sanity-check grounding without leaving the builder")}
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runQuery()}
                placeholder={t("agentStudio.builder.tabs.knowledge.queryPlaceholder", "e.g. What is the application fee?")}
                className="w-full py-2.5 pl-8 pr-3 text-sm text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
              />
            </div>
            <button
              onClick={runQuery}
              disabled={querying || attached.length === 0}
              className="flex items-center gap-1.5 rounded-xl bg-accent-violet-50 px-4 py-2 text-sm font-medium text-accent-violet-700 hover:brightness-95 disabled:opacity-50 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
            >
              {querying && <Loader2 size={13} className="animate-spin" />}
              {t("agentStudio.builder.tabs.knowledge.query", "Query")}
            </button>
          </div>
          {attached.length === 0 && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.knowledge.attachFirst", "Add a knowledge base tool above to test retrieval.")}
            </p>
          )}
          {error && <p className="text-xs text-status-danger-text dark:text-status-danger">{error}</p>}

          {results.length > 0 && (
            <div className="flex flex-col gap-2">
              {results.map((r) => (
                <div key={r.id} className="p-3 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-ink-muted dark:text-ink-dark-muted">{r.source}</span>
                    <span className="rounded-full bg-accent-violet-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-violet-700 dark:bg-accent-violet-500/15 dark:text-accent-violet-300">
                      {r.score.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-sm text-ink dark:text-ink-dark">{r.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
