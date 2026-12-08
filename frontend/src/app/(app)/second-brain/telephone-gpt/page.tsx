"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, EllipsisVertical, FileText, MessageSquare, MessagesSquare, Minus, Phone, Plus, Search, Send, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { SecondBrainPageHeader } from "@/features/second-brain/components/second-brain-shell";
import { Drawer } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/loader";
import { cn } from "@/lib/utils";
import {
  gptThreads as initialThreads,
  fmtRelative,
  type GPTThread,
  type GPTMessage,
  type Citation,
  type CitationSourceType,
} from "@mock/second-brain/second-brain";
import { useT } from "@/lib/i18n/language-provider";
import { useAuth } from "@/lib/auth/auth-context";
import { EditOnly, ReadOnlyScope } from "@/lib/auth/use-access";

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
      className="inline-flex items-center gap-2 rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-3 py-1.5 text-[12px] font-medium text-accent-violet-600 transition-colors hover:bg-accent-violet-500/20 max-sm:min-h-10"
    >
      <Icon size={14} />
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
    <div className="mt-3 w-full max-w-[640px] rounded-2xl border border-white bg-white/70 p-3 shadow-[0_6px_16px_rgba(41,123,85,0.07)] sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-3 max-sm:flex-wrap">
        <p className="flex min-w-0 items-center gap-2.5 text-[14px] font-semibold text-ink [overflow-wrap:anywhere]">
          <span className="glass-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]">
            <Sparkles size={15} />
          </span>
          {t("secondBrain.telephoneGpt.proposedPatch", "Proposed Patch")} — {patch.targetLabel}
        </p>
        {patch.status === "applied" && (
          <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-status-success-text">
            <Check size={13} /> {t("secondBrain.telephoneGpt.addedToPromptBuilder", "Added to Prompt Builder")}
          </span>
        )}
        {patch.status === "discarded" && (
          <span className="shrink-0 text-[12px] font-medium text-ink-muted">{t("secondBrain.telephoneGpt.discarded", "Discarded")}</span>
        )}
      </div>
      <div className="flex flex-col gap-2.5 text-[13px] leading-relaxed [overflow-wrap:anywhere]">
        <div className="flex gap-3 rounded-xl bg-status-danger-bg px-3 py-3 text-status-danger-text sm:px-3.5">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-danger text-white">
            <Minus size={14} strokeWidth={3} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{t("secondBrain.telephoneGpt.beforeLabel", "Before")}</p>
            <p>{patch.diffBefore}</p>
          </div>
        </div>
        <div className="flex gap-3 rounded-xl bg-status-success-bg px-3 py-3 text-status-success-text sm:px-3.5">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-success text-white">
            <Check size={14} strokeWidth={3} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{t("secondBrain.telephoneGpt.afterLabel", "After")}</p>
            <p>{patch.diffAfter}</p>
          </div>
        </div>
      </div>
      {patch.status === "pending" && (
        <ReadOnlyScope sub="second_brain.telephone_gpt">
        <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onSend(message.id)}
            className="h-10 rounded-[12px] border border-white/35 bg-gradient-accent px-4 text-[13px] font-semibold text-white shadow-[0_10px_22px_rgba(41,123,85,0.3),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105"
          >
            {t("secondBrain.telephoneGpt.sendToPromptBuilder", "Send to Prompt Builder")}
          </button>
          <button
            onClick={() => onDiscard(message.id)}
            className="h-10 rounded-[12px] border border-white bg-white/80 px-4 text-[13px] font-semibold text-[#345746] shadow-[0_4px_12px_rgba(41,123,85,0.08)] transition-colors hover:bg-white"
          >
            {t("secondBrain.telephoneGpt.discard", "Discard")}
          </button>
        </div>
        </ReadOnlyScope>
      )}
    </div>
  );
}

/** ⋮ menu on a conversation row. */
function ThreadMenu({ onDelete, label, deleteLabel }: { onDelete: () => void; label: string; deleteLabel: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/70 max-sm:h-10 max-sm:w-10"
      >
        <EllipsisVertical size={17} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <ul className="absolute right-0 top-full z-20 mt-1.5 min-w-[150px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl">
            <li>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
                className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-status-danger-text hover:bg-status-danger-bg max-sm:min-h-10"
              >
                <Trash2 size={14} /> {deleteLabel}
              </button>
            </li>
          </ul>
        </>
      )}
    </div>
  );
}

function dayBucket(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  return "Earlier";
}

export default function TelephoneGptPage() {
  const t = useT();
  const { user } = useAuth();
  const [threads, setThreads] = useState<GPTThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreads[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [citationDrawer, setCitationDrawer] = useState<Citation | null>(null);
  const messageListRef = useRef<HTMLDivElement>(null);

  const activeThread = useMemo(() => threads.find((th) => th.id === activeThreadId), [threads, activeThreadId]);

  const sortedThreads = useMemo(
    () =>
      [...threads]
        .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
        .filter((th) => !search || th.title.toLowerCase().includes(search.toLowerCase())),
    [threads, search]
  );

  const grouped = useMemo(() => {
    const order = ["Today", "Yesterday", "Earlier"];
    const map = new Map<string, GPTThread[]>();
    sortedThreads.forEach((th) => {
      const k = dayBucket(th.lastMessageAt);
      map.set(k, [...(map.get(k) ?? []), th]);
    });
    return order.filter((k) => map.has(k)).map((k) => ({ label: k, items: map.get(k)! }));
  }, [sortedThreads]);

  const updateThread = (threadId: string, updater: (th: GPTThread) => GPTThread) => {
    setThreads((prev) => prev.map((th) => (th.id === threadId ? updater(th) : th)));
  };

  // On a phone the chat sits below the conversation list, so bring it into view after a pick.
  const chatRef = useRef<HTMLElement>(null);
  const revealChat = () => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => chatRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  const handleNewChat = () => {
    const newThread: GPTThread = {
      id: `th_${Date.now()}`,
      title: "New conversation",
      createdBy: user?.name ?? "",
      lastMessageAt: new Date().toISOString(),
      messages: [],
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    revealChat();
  };

  const handleDeleteThread = (id: string) => {
    const remaining = threads.filter((th) => th.id !== id);
    setThreads(remaining);
    if (id === activeThreadId) setActiveThreadId(remaining[0]?.id ?? "");
  };

  const handleSend = () => {
    if (!draft.trim() || !activeThread || streaming) return;
    const userMsg: GPTMessage = { id: `m_${Date.now()}`, role: "user", content: draft.trim() };
    const isFirstMessage = activeThread.messages.length === 0;
    updateThread(activeThread.id, (th) => ({
      ...th,
      title: isFirstMessage ? draft.trim().slice(0, 60) : th.title,
      lastMessageAt: new Date().toISOString(),
      messages: [...th.messages, userMsg],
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
      updateThread(activeThread.id, (th) => ({
        ...th,
        lastMessageAt: new Date().toISOString(),
        messages: [...th.messages, assistantMsg],
      }));
      setStreaming(false);
    }, 1100);
  };

  const handleSendPatch = (messageId: string) => {
    if (!activeThread) return;
    updateThread(activeThread.id, (th) => ({
      ...th,
      messages: th.messages.map((m) =>
        m.id === messageId && m.proposedPatch ? { ...m, proposedPatch: { ...m.proposedPatch, status: "applied" } } : m
      ),
    }));
  };

  const handleDiscardPatch = (messageId: string) => {
    if (!activeThread) return;
    updateThread(activeThread.id, (th) => ({
      ...th,
      messages: th.messages.map((m) =>
        m.id === messageId && m.proposedPatch ? { ...m, proposedPatch: { ...m.proposedPatch, status: "discarded" } } : m
      ),
    }));
  };

  // Opening a conversation starts at its top; new messages then scroll into view.
  useEffect(() => {
    messageListRef.current?.scrollTo({ top: 0 });
  }, [activeThreadId]);
  const messageCount = activeThread?.messages.length ?? 0;
  const seenCount = useRef(messageCount);
  useEffect(() => {
    if (messageCount > seenCount.current || streaming) {
      messageListRef.current?.scrollTo({ top: messageListRef.current.scrollHeight, behavior: "smooth" });
    }
    seenCount.current = messageCount;
  }, [messageCount, streaming]);

  const preview = (th: GPTThread) => th.messages.find((m) => m.role === "user")?.content ?? t("secondBrain.telephoneGpt.noMessages", "No messages yet");

  return (
    <>
      <SecondBrainPageHeader
        title={t("secondBrain.telephoneGpt.title", "Telephone GPT")}
        subtitle={t("secondBrain.telephoneGpt.subtitle", "Analyze call conversations, get instant insights, and build better prompts for your agents.")}
        icon={<Phone size={24} />}
      />

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2.5 sm:p-3 lg:flex-row lg:gap-4 lg:overflow-visible lg:p-4">
          {/* ---- conversations (full height) ---- */}
          <aside className="glass-card flex w-[420px] shrink-0 flex-col gap-3.5 p-4 max-xl:w-[340px] max-lg:max-h-[42dvh] max-lg:w-full max-sm:p-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[20px] font-bold tracking-[-0.02em] text-ink">
                {t("secondBrain.telephoneGpt.conversations", "Conversations")}
              </h2>
              <EditOnly sub="second_brain.telephone_gpt">
              <button
                type="button"
                onClick={handleNewChat}
                className="flex h-11 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105"
              >
                <Plus size={16} /> {t("secondBrain.telephoneGpt.newChat", "New Chat")}
              </button>
              </EditOnly>
            </div>

            <label className="glass-pill flex h-11 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("secondBrain.telephoneGpt.searchConversations", "Search conversations...")}
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
              />
            </label>

            <div className="scrollbar-thin -mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-1">
              {grouped.length === 0 && (
                <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
                  <MessagesSquare className="text-ink-muted" size={26} />
                  <p className="text-sm text-ink-muted">{t("secondBrain.telephoneGpt.noConversations", "No conversations found.")}</p>
                </div>
              )}
              {grouped.map((g) => (
                <div key={g.label} className="mb-3">
                  <p className="px-1 pb-2 text-[13px] font-medium text-ink-muted">{g.label}</p>
                  <ul className="flex list-none flex-col gap-2">
                    {g.items.map((th) => {
                      const selected = th.id === activeThreadId;
                      return (
                        <li key={th.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-current={selected ? "true" : undefined}
                            onClick={() => {
                              setActiveThreadId(th.id);
                              revealChat();
                            }}
                            onKeyDown={(e) => {
                              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                setActiveThreadId(th.id);
                                revealChat();
                              }
                            }}
                            className={cn(
                              "flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-all duration-200",
                              selected
                                ? "border-accent-violet-500/45 bg-[linear-gradient(90deg,rgba(41,123,85,0.14),rgba(45,180,110,0.06))] shadow-[0_6px_18px_rgba(41,123,85,0.12)]"
                                : "border-white/80 bg-white/55 hover:-translate-y-px hover:bg-white/80"
                            )}
                          >
                            <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
                              <MessageSquare size={19} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="truncate text-[14.5px] font-bold text-ink" title={th.title}>
                                  {th.title}
                                </p>
                                <span className="shrink-0 text-[11.5px] text-ink-muted">{fmtRelative(th.lastMessageAt)}</span>
                              </div>
                              <p className="mt-0.5 truncate text-[12.5px] text-ink-muted">{preview(th)}</p>
                            </div>
                            <EditOnly sub="second_brain.telephone_gpt">
                              <ThreadMenu
                                label={t("secondBrain.telephoneGpt.moreOptions", "More options")}
                                deleteLabel={t("secondBrain.telephoneGpt.deleteChat", "Delete chat")}
                                onDelete={() => handleDeleteThread(th.id)}
                              />
                            </EditOnly>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </aside>

          {/* ---- conversation ---- */}
          <section ref={chatRef} className="glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden max-lg:h-[68dvh] max-lg:min-h-[420px] max-lg:flex-none">
            <div ref={messageListRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
              {!activeThread || activeThread.messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                  <span className="glass-tile flex h-16 w-16 items-center justify-center rounded-[20px]">
                    <Sparkles size={28} />
                  </span>
                  <p className="max-w-[420px] text-[16px] font-semibold text-ink">
                    {t("secondBrain.telephoneGpt.emptyStateTitle", "Describe a prompt change, ask about call data, or investigate a breach trend.")}
                  </p>
                  <p className="max-w-sm text-[13px] text-ink-muted">
                    {t("secondBrain.telephoneGpt.emptyStateHint", "Every substantive claim will cite its source. Proposed prompt patches can be sent to Prompt Builder for review.")}
                  </p>
                </div>
              ) : (
                <div className="mx-auto flex max-w-[860px] flex-col gap-5">
                  {activeThread.messages.map((m) => (
                    <div key={m.id} className={cn("flex items-start gap-2 sm:gap-3", m.role === "user" ? "justify-end" : "justify-start")}>
                      {m.role === "assistant" && (
                        <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] max-sm:h-9 max-sm:w-9">
                          <Phone size={19} />
                        </span>
                      )}
                      <div className={cn("flex min-w-0 max-w-[88%] flex-col max-sm:max-w-[calc(100%-2.75rem)]", m.role === "user" ? "items-end" : "items-start")}>
                        <div
                          className={cn(
                            "px-4 py-3 text-[14px] leading-relaxed [overflow-wrap:anywhere]",
                            m.role === "user"
                              ? "rounded-[18px] rounded-br-md bg-gradient-accent text-white shadow-[0_8px_20px_rgba(41,123,85,0.28)]"
                              : "rounded-[18px] rounded-tl-md border border-white bg-white/80 text-ink shadow-[0_6px_16px_rgba(41,123,85,0.07)]"
                          )}
                        >
                          {m.content}
                        </div>
                        {m.proposedPatch && <PatchProposalCard message={m} onSend={handleSendPatch} onDiscard={handleDiscardPatch} />}
                        {m.citations && m.citations.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {m.citations.map((c) => (
                              <CitationChip key={c.id} citation={c} onOpen={setCitationDrawer} />
                            ))}
                          </div>
                        )}
                      </div>
                      {m.role === "user" && (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-accent text-[14px] font-bold max-sm:h-8 max-sm:w-8 text-white shadow-[0_6px_14px_rgba(41,123,85,0.3),0_0_0_3px_rgba(255,255,255,0.8)]">
                          {activeThread.createdBy.charAt(0)}
                        </span>
                      )}
                    </div>
                  ))}
                  {streaming && (
                    <div className="flex items-start gap-2 sm:gap-3">
                      <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] max-sm:h-9 max-sm:w-9">
                        <Phone size={19} />
                      </span>
                      <div className="flex items-center gap-2.5 rounded-[18px] rounded-tl-md border border-white bg-white/80 px-4 py-3 text-[14px] text-ink-muted">
                        <Spinner size={14} /> {t("secondBrain.telephoneGpt.thinking", "Thinking…")}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ---- composer (lives in the chat column) ---- */}
        <ReadOnlyScope sub="second_brain.telephone_gpt">
        <div className="flex shrink-0 items-center gap-2 border-t border-accent-violet-500/10 p-2.5 sm:gap-3 sm:p-3">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend())}
            placeholder={t("secondBrain.telephoneGpt.composerPlaceholder", "Describe a prompt change or ask about call data…")}
            disabled={!activeThread || streaming}
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-[14px] border border-accent-violet-500/20 bg-white/70 px-4 text-[14px] text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] disabled:opacity-60"
          />
          <button
            onClick={handleSend}
            disabled={!draft.trim() || !activeThread || streaming}
            className="flex h-12 w-14 shrink-0 items-center justify-center rounded-[14px] border border-white/35 bg-gradient-accent text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
            aria-label={t("secondBrain.telephoneGpt.send", "Send")}
          >
            <Send size={19} />
          </button>
        </div>
        </ReadOnlyScope>
          </section>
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
          <div className="flex flex-col gap-3 px-4 py-5 sm:px-6">
            <p className="text-sm text-ink">{citationDrawer.detail}</p>
          </div>
        )}
      </Drawer>
    </>
  );
}
