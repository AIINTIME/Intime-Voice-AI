"use client";

import { useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { knowledgeCollections, mockRetrieval } from "@/lib/agent-studio-data";
import { TabPanel } from "./shared";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export function KnowledgeTab({ agentId }: { agentId: string }) {
  const t = useT();
  const [attached, setAttached] = useState<string[]>(["kb_hit_admissions_faq"]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ReturnType<typeof mockRetrieval>>([]);

  function toggle(id: string) {
    setAttached((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  function runQuery() {
    setResults(mockRetrieval(query));
  }

  return (
    <TabPanel>
      <div className="flex items-center gap-2 border-b border-accent-teal-200/50 pb-2 text-accent-teal-700 dark:border-accent-teal-500/20 dark:text-accent-teal-300">
        <BookOpen size={15} />
        <h3 className="text-sm font-bold">{t("agentStudio.builder.tabs.knowledge.attachedCollections", "Attached Collections")}</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        {knowledgeCollections.map((c) => {
          const isAttached = attached.includes(c.id);
          return (
            <button
              key={c.id}
              onClick={() => toggle(c.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                isAttached
                  ? "bg-accent-purple-500 text-white"
                  : "bg-ink/5 text-ink-muted hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark-muted"
              )}
            >
              {c.name}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-col gap-2">
        <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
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
              className="w-full rounded-xl bg-base py-2 pl-8 pr-3 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </div>
          <button
            onClick={runQuery}
            className="rounded-xl bg-accent-teal-50 px-4 py-2 text-sm font-medium text-accent-teal-700 hover:brightness-95 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
          >
            {t("agentStudio.builder.tabs.knowledge.query", "Query")}
          </button>
        </div>

        {results.length > 0 && (
          <div className="flex flex-col gap-2">
            {results.map((r) => (
              <div key={r.id} className="rounded-xl bg-base p-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-ink-muted dark:text-ink-dark-muted">{r.source}</span>
                  <span className="rounded-full bg-accent-teal-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-teal-700 dark:bg-accent-teal-500/15 dark:text-accent-teal-300">
                    {r.score.toFixed(2)}
                  </span>
                </div>
                <p className="text-sm text-ink dark:text-ink-dark">{r.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </TabPanel>
  );
}
