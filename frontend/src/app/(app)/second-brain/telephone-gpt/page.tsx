"use client";

import { useMemo, useRef, useState } from "react";
import { Send, Plus, FileText, Phone, TrendingUp, X, Check, PanelRightClose, PanelRightOpen } from "lucide-react";
import { SecondBrainPageHeader } from "@/features/second-brain/components/second-brain-shell";
import { Drawer } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import {
  gptThreads as initialThreads,
  fmtRelative,
  type GPTThread,
  type GPTMessage,
  type Citation,
  type CitationSourceType,
} from "@/features/second-brain/data/second-brain";
import { useT } from "@/lib/i18n/language-provider";

const citationIcon: Record<CitationSourceType, typeof FileText> = {
  "kb-doc": FileText,
  "call-record": Phone,
  "breach-trend": TrendingUp,
};

const citationLabelMeta: Record<CitationSourceType, { key: string; fallback: string }> = {
  "kb-doc": { key: "secondBrain.telephoneGpt.citation.kbDoc", fallback: "KB Document" },
  "call-record": { key: "secondBrain.telephoneGpt.citation.callRecord", fallback: "Call Record" },
  "breach-trend": { key: "secondBrain.telephoneGpt.citation.breachTrend", fallback: "Breach Trend" },
};

function CitationChip({ citation, onOpen }: { citation: Citation; onOpen: (c: Citation) => void }) {
  const Icon = citationIcon[citation.type];
  return (
    <button
      onClick={() => onOpen(citation)}
      className="inline-flex items-center gap-1.5 rounded-full border border-accent-fuchsia-200 bg-accent-fuchsia-50 px-2.5 py-1 text-[11px] font-medium text-accent-fuchsia-700 transition-colors hover:bg-accent-fuchsia-100 dark:border-accent-fuchsia-500/30 dark:bg-accent-fuchsia-500/10 dark:text-accent-fuchsia-300 dark:hover:bg-accent-fuchsia-500/20"
    >
      <Icon size={11} />
      {citation.label}
    </button>
  );
}

function PatchProposalCard({
  message,
  onSend,
  onDiscard,
}: {
  message: GPTMessage;
  onSend: (messageId: string) => void;
  onDiscard: (messageId: string) => void;
}) {
  const t = useT();
  const patch = message.proposedPatch;
  if (!patch) return null;

  return (
    <div className="mt-3 max-w-xl rounded-2xl border border-accent-fuchsia-200 bg-white p-4 dark:border-accent-fuchsia-500/30 dark:bg-white/[0.02]">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent-fuchsia-700 dark:text-accent-fuchsia-300">
          {t("secondBrain.telephoneGpt.proposedPatch", "Proposed Patch")} — {patch.targetLabel}
        </p>
        {patch.status === "applied" && (
          <span className="flex items-center gap-1 text-[11px] font-medium text-status-success-text dark:text-status-success">
            <Check size={12} /> {t("secondBrain.telephoneGpt.addedToPromptBuilder", "Added to Prompt Builder")}
          </span>
        )}
        {patch.status === "discarded" && (
          <span className="text-[11px] font-medium text-ink-muted dark:text-ink-dark-muted">{t("secondBrain.telephoneGpt.discarded", "Discarded")}</span>
        )}
      </div>
      <div className="flex flex-col gap-2 text-xs leading-relaxed">
        <div className="rounded-lg bg-status-danger-bg px-3 py-2 text-status-danger-text dark:bg-status-danger/10 dark:text-status-danger">
          <span className="mr-1 font-semibold">{t("secondBrain.telephoneGpt.before", "− Before:")}</span>
          {patch.diffBefore}
        </div>
        <div className="rounded-lg bg-status-success-bg px-3 py-2 text-status-success-text dark:bg-status-success/10 dark:text-status-success">
          <span className="mr-1 font-semibold">{t("secondBrain.telephoneGpt.after", "+ After:")}</span>
          {patch.diffAfter}
        </div>
      </div>
      {patch.status === "pending" && (
        <div className="mt-3 flex items-center gap-2">
          <button
            onClick={() => onSend(message.id)}
            className="rounded-xl bg-accent-fuchsia-600 px-3 py-1.5 text-xs font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110"
          >
            {t("secondBrain.telephoneGpt.sendToPromptBuilder", "Send to Prompt Builder")}
          </button>
          <button
            onClick={() => onDiscard(message.id)}
            className="rounded-xl bg-base px-3 py-1.5 text-xs font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
          >
            {t("secondBrain.telephoneGpt.discard", "Discard")}
          </button>
        </div>
      )}
    </div>
  );
}

export default function TelephoneGptPage() {
  const t = useT();
  const [threads, setThreads] = useState<GPTThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreads[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [citationDrawer, setCitationDrawer] = useState<Citation | null>(null);
  const [threadListOpen, setThreadListOpen] = useState(false);
  const messageListRef = useRef<HTMLDivElement>(null);

  const activeThread = useMemo(() => threads.find((t) => t.id === activeThreadId), [threads, activeThreadId]);

  const sortedThreads = useMemo(
    () => [...threads].sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()),
    [threads]
  );

  const updateThread = (threadId: string, updater: (t: GPTThread) => GPTThread) => {
    setThreads((prev) => prev.map((t) => (t.id === threadId ? updater(t) : t)));
  };

  const handleNewChat = () => {
    const newThread: GPTThread = {
      id: `th_${Date.now()}`,
      title: "New conversation",
      createdBy: "Mainak Chaudhuri",
      lastMessageAt: new Date().toISOString(),
      messages: [],
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
  };

  const handleSend = () => {
    if (!draft.trim() || !activeThread || streaming) return;
    const userMsg: GPTMessage = { id: `m_${Date.now()}`, role: "user", content: draft.trim() };
    const isFirstMessage = activeThread.messages.length === 0;
    updateThread(activeThread.id, (t) => ({
      ...t,
      title: isFirstMessage ? draft.trim().slice(0, 60) : t.title,
      lastMessageAt: new Date().toISOString(),
      messages: [...t.messages, userMsg],
    }));
    setDraft("");
    setStreaming(true);

    setTimeout(() => {
      const assistantMsg: GPTMessage = {
        id: `m_${Date.now() + 1}`,
        role: "assistant",
        content:
          "Grounded answer would appear here, citing the specific call records, KB documents, or breach-trend datapoints behind the claim — this is a simulated response for the mock data layer.",
        citations: [
          { id: `c_${Date.now()}`, type: "kb-doc", label: "Relevant KB Source.pdf", detail: "Cited section backing this response" },
        ],
      };
      updateThread(activeThread.id, (t) => ({
        ...t,
        lastMessageAt: new Date().toISOString(),
        messages: [...t.messages, assistantMsg],
      }));
      setStreaming(false);
    }, 1100);
  };

  const handleSendPatch = (messageId: string) => {
    if (!activeThread) return;
    updateThread(activeThread.id, (t) => ({
      ...t,
      messages: t.messages.map((m) =>
        m.id === messageId && m.proposedPatch ? { ...m, proposedPatch: { ...m.proposedPatch, status: "applied" } } : m
      ),
    }));
  };

  const handleDiscardPatch = (messageId: string) => {
    if (!activeThread) return;
    updateThread(activeThread.id, (t) => ({
      ...t,
      messages: t.messages.map((m) =>
        m.id === messageId && m.proposedPatch ? { ...m, proposedPatch: { ...m.proposedPatch, status: "discarded" } } : m
      ),
    }));
  };

  return (
    <>
      <SecondBrainPageHeader title={t("secondBrain.telephoneGpt.title", "Telephone GPT")} subtitle={t("secondBrain.title", "Second Brain")} />

      <div className="flex min-h-0 flex-1">
        {/* Message column — message list scrolls, composer pinned */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div ref={messageListRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {!activeThread || activeThread.messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <p className="text-sm font-medium text-ink dark:text-ink-dark">{t("secondBrain.telephoneGpt.emptyStateTitle", "Describe a prompt change, ask about call data, or investigate a breach trend.")}</p>
                <p className="max-w-sm text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t("secondBrain.telephoneGpt.emptyStateHint", "Every substantive claim will cite its source. Proposed prompt patches can be sent to Prompt Builder for review.")}
                </p>
              </div>
            ) : (
              <div className="mx-auto flex max-w-2xl flex-col gap-5">
                {activeThread.messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                    <div className={cn("flex max-w-[85%] flex-col", m.role === "user" ? "items-end" : "items-start")}>
                      <div
                        className={cn(
                          "rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                          m.role === "user"
                            ? "bg-accent-blue-700 text-white"
                            : "border border-accent-fuchsia-200/70 bg-white text-ink dark:border-accent-fuchsia-500/25 dark:bg-white/[0.02] dark:text-ink-dark"
                        )}
                      >
                        {m.content}
                      </div>
                      {m.citations && m.citations.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {m.citations.map((c) => (
                            <CitationChip key={c.id} citation={c} onOpen={setCitationDrawer} />
                          ))}
                        </div>
                      )}
                      {m.proposedPatch && (
                        <PatchProposalCard message={m} onSend={handleSendPatch} onDiscard={handleDiscardPatch} />
                      )}
                    </div>
                  </div>
                ))}
                {streaming && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-accent-fuchsia-200/70 bg-white px-4 py-2.5 text-sm text-ink-muted dark:border-accent-fuchsia-500/25 dark:bg-white/[0.02] dark:text-ink-dark-muted">
                      {t("secondBrain.telephoneGpt.thinking", "Thinking…")}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Composer — fixed footer, pinned, never scrolls */}
          <div className="flex h-16 shrink-0 items-center gap-3 border-t border-ink/10 px-6 dark:border-white/10">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend())}
              placeholder={t("secondBrain.telephoneGpt.composerPlaceholder", "Describe a prompt change or ask about call data…")}
              disabled={!activeThread || streaming}
              className="flex-1 rounded-xl bg-base px-4 py-2.5 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted disabled:opacity-60 dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
            <button
              onClick={handleSend}
              disabled={!draft.trim() || !activeThread || streaming}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-fuchsia-600 text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={t("secondBrain.telephoneGpt.send", "Send")}
            >
              <Send size={16} />
            </button>
          </div>
        </div>

        {/* Thread list — collapsed rail by default, right side, own scroll when expanded */}
        <div
          className={cn(
            "flex shrink-0 flex-col border-l border-ink/10 transition-[width] duration-200 ease-soft dark:border-white/10",
            threadListOpen ? "w-64" : "w-12"
          )}
        >
          <div className="flex h-12 shrink-0 items-center justify-center border-b border-ink/10 dark:border-white/10">
            <button
              onClick={() => setThreadListOpen((o) => !o)}
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
              aria-label={threadListOpen ? t("secondBrain.telephoneGpt.collapseHistory", "Collapse chat history") : t("secondBrain.telephoneGpt.expandHistory", "Expand chat history")}
              title={threadListOpen ? t("secondBrain.telephoneGpt.collapseHistory", "Collapse chat history") : t("secondBrain.telephoneGpt.expandHistory", "Expand chat history")}
            >
              {threadListOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </button>
          </div>

          {threadListOpen ? (
            <>
              <div className="shrink-0 p-3">
                <button
                  onClick={handleNewChat}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-fuchsia-600 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110"
                >
                  <Plus size={14} /> {t("secondBrain.telephoneGpt.newChat", "New Chat")}
                </button>
              </div>
              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
                {sortedThreads.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveThreadId(t.id)}
                    className={cn(
                      "mb-1 flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-left transition-colors",
                      t.id === activeThreadId
                        ? "bg-accent-fuchsia-50 dark:bg-accent-fuchsia-500/10"
                        : "hover:bg-ink/5 dark:hover:bg-white/5"
                    )}
                  >
                    <span
                      className={cn(
                        "w-full truncate text-sm font-medium",
                        t.id === activeThreadId ? "text-accent-fuchsia-700 dark:text-accent-fuchsia-300" : "text-ink dark:text-ink-dark"
                      )}
                      title={t.title}
                    >
                      {t.title}
                    </span>
                    <span className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{fmtRelative(t.lastMessageAt)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button
              onClick={handleNewChat}
              className="mx-auto mt-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
              aria-label={t("secondBrain.telephoneGpt.newChat", "New chat")}
              title={t("secondBrain.telephoneGpt.newChat", "New chat")}
            >
              <Plus size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Citation source drawer */}
      <Drawer
        open={!!citationDrawer}
        onClose={() => setCitationDrawer(null)}
        title={citationDrawer ? t(citationLabelMeta[citationDrawer.type].key, citationLabelMeta[citationDrawer.type].fallback) : ""}
        subtitle={citationDrawer?.label}
        width="w-[440px]"
      >
        {citationDrawer && (
          <div className="flex flex-col gap-3 px-6 py-5">
            <p className="text-sm text-ink dark:text-ink-dark">{citationDrawer.detail}</p>
          </div>
        )}
      </Drawer>
    </>
  );
}
