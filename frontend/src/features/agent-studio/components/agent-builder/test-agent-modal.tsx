"use client";

import { useEffect, useRef, useState } from "react";
import { History, MessageSquare, Phone, Send, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  testAgentChat,
  listPlaygroundSessions,
  getPlaygroundSession,
  deletePlaygroundSession,
  type TestChatMessage,
  type PlaygroundSessionSummary,
} from "@/features/agent-studio/api/agents";
import { VoiceTestPanel } from "./voice-test-panel";
import { useT } from "@/lib/i18n/language-provider";
import { Portal } from "@/components/ui/portal";

type Mode = "text" | "voice" | "history";
const MODES: Mode[] = ["text", "voice", "history"];
/** The active tab sits on a soft two-tone pill in its own colour family. Voice is blue to green, like the call screen below it. */
const TAB_PILLS: Record<Mode, string> = {
  text: "linear-gradient(90deg,rgba(31,154,99,0.16),rgba(150,226,170,0.30))",
  voice: "linear-gradient(90deg,rgba(30,111,240,0.16),rgba(61,220,151,0.26))",
  history: "linear-gradient(90deg,rgba(217,96,11,0.15),rgba(255,196,110,0.30))",
};

/** Each tab has its own colour: label, icon and the gliding underline all take it when the tab is active. */
const TAB_COLORS: Record<Mode, string> = {
  text: "#1f9a63",
  voice: "#2f7de1",
  history: "#d9600b",
};

/** How long the closing slide runs. Keep it above the `sheet-down` / `sheet-pop-out` duration in globals.css. */
const SHEET_CLOSE_MS = 280;

export function TestAgentModal({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("text");
  // Which way the new tab sits compared with the old one: decides the side the panel slides in from.
  const [dir, setDir] = useState<"fwd" | "back">("fwd");

  function switchMode(next: Mode) {
    if (next === mode) return;
    setDir(MODES.indexOf(next) > MODES.indexOf(mode) ? "fwd" : "back");
    setMode(next);
  }
  const [messages, setMessages] = useState<TestChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedVersion, setUsedVersion] = useState<number | null>(null);
  const [sessions, setSessions] = useState<PlaygroundSessionSummary[]>([]);

  // Closing plays the slide-down first, then tells the parent to unmount the modal.
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const state = closing ? "closed" : "open";

  function close() {
    if (closing) return;
    setClosing(true);
    closeTimer.current = setTimeout(onClose, SHEET_CLOSE_MS);
  }

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  function refreshSessions() {
    listPlaygroundSessions(agentId)
      .then((res) => setSessions(res.sessions))
      .catch(() => setSessions([]));
  }

  useEffect(() => {
    if (mode === "history") refreshSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  async function send() {
    const text = input.trim();
    if (!text || sending) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setSending(true);
    setError(null);
    try {
      const res = await testAgentChat(agentId, next, sessionId);
      setMessages([...next, { role: "assistant", content: res.reply }]);
      setUsedVersion(res.usedVersion);
      setSessionId(res.sessionId);
    } catch {
      setError(t("agentStudio.builder.testAgent.failed", "Failed to reach the agent — check the connection and try again."));
    } finally {
      setSending(false);
    }
  }

  async function openSession(id: string) {
    try {
      const detail = await getPlaygroundSession(agentId, id);
      setMessages(detail.messages);
      setSessionId(detail.id);
      switchMode("text");
    } catch {
      setError(t("agentStudio.builder.testAgent.loadFailed", "Failed to load that conversation."));
    }
  }

  function removeSession(id: string) {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    deletePlaygroundSession(agentId, id).catch(() => refreshSessions());
  }

  return (
    <Portal>
    <div className={cn("fixed inset-0 z-50 flex items-center justify-center p-4 max-sm:items-end max-sm:p-0", closing && "pointer-events-none")}>
      <div data-state={state} onClick={close} className="sheet-backdrop absolute inset-0 bg-black/45" />
      <div
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-hidden={closing}
        className="sheet-panel relative flex h-[min(620px,88dvh)] w-full max-w-md flex-col rounded-[22px] max-sm:h-[88dvh] max-sm:rounded-b-none bg-white/95 shadow-[0_24px_56px_rgba(41,123,85,0.20),0_6px_16px_rgba(41,123,85,0.09)] backdrop-blur-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 rounded-t-[22px] border-b border-ink/10 bg-[linear-gradient(120deg,rgba(45,180,110,0.30)_0%,rgba(41,123,85,0.14)_45%,rgba(255,255,255,0)_100%)] p-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-ink">
              {t("agentStudio.builder.testAgent.title", "Test Agent")}
            </h2>
            <p className="text-xs text-ink-muted">
              {usedVersion
                ? `${t("agentStudio.builder.testAgent.testingVersion", "Testing published")} v${usedVersion}`
                : mode === "text"
                  ? t("agentStudio.builder.testAgent.description", "Text-only test of the published version — no call is placed.")
                  : t("agentStudio.builder.testAgent.voiceDescription", "Voice test of the published version — no phone call is placed.")}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t("ui.drawer.close", "Close")}
            className="group flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-red-500 bg-white text-red-500 shadow-sm transition-colors duration-200 hover:bg-red-500 hover:text-white focus-visible:bg-red-500 focus-visible:text-white focus-visible:outline-none max-sm:h-10 max-sm:w-10"
          >
            <X size={18} strokeWidth={2.6} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:rotate-90 motion-reduce:transition-none" />
          </button>
        </div>

        <div className="relative grid shrink-0 grid-cols-3 border-b border-ink/10 px-4 pb-1.5 pt-3">
          {([
            { key: "text" as const, label: t("agentStudio.builder.testAgent.textMode", "Text"), icon: MessageSquare },
            { key: "voice" as const, label: t("agentStudio.builder.testAgent.voiceMode", "Voice"), icon: Phone },
            { key: "history" as const, label: t("agentStudio.builder.testAgent.historyMode", "History"), icon: History },
          ]).map((tabDef) => (
            <button
              key={tabDef.key}
              onClick={() => switchMode(tabDef.key)}
              style={
                mode === tabDef.key
                  ? { color: TAB_COLORS[tabDef.key], backgroundImage: TAB_PILLS[tabDef.key] }
                  : undefined
              }
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-200 max-sm:min-h-11",
                mode !== tabDef.key && "text-ink-muted hover:text-ink"
              )}
            >
              <tabDef.icon
                size={14}
                className={cn(
                  "transition-transform duration-300 ease-out motion-reduce:transition-none",
                  mode === tabDef.key && "scale-110"
                )}
              />
              {tabDef.label}
            </button>
          ))}
          {/* One underline that glides to the active tab instead of each tab drawing its own. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-4 h-0.5 w-[calc((100%-2rem)/3)] rounded-full transition-[transform,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
            style={{ transform: `translateX(${MODES.indexOf(mode) * 100}%)`, backgroundColor: TAB_COLORS[mode] }}
          />
        </div>

        {/* The panel is re-created on every switch, so it plays its entrance: it slides in from the side of the tab that was picked. */}
        <div
          key={mode}
          className={cn("flex min-h-0 flex-1 flex-col overflow-hidden rounded-b-[22px] max-sm:rounded-b-none", dir === "fwd" ? "view-slide-fwd" : "view-slide-back")}
        >
        {mode === "voice" ? (
          <VoiceTestPanel agentId={agentId} />
        ) : mode === "history" ? (
          <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
            {sessions.length === 0 && (
              <p className="m-auto text-center text-sm text-ink-muted">
                {t("agentStudio.builder.testAgent.noHistory", "No past conversations yet.")}
              </p>
            )}
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => openSession(s.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 bg-white/50 px-3 py-2.5 text-left hover:border-accent-blue-400"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {s.preview || t("agentStudio.builder.testAgent.untitled", "(no messages)")}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {s.messageCount} {t("agentStudio.builder.testAgent.messages", "messages")} ·{" "}
                    {new Date(s.updatedAt).toLocaleString()}
                  </p>
                </div>
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSession(s.id);
                  }}
                  className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text max-sm:flex max-sm:h-10 max-sm:w-10 max-sm:items-center max-sm:justify-center max-sm:p-0"
                >
                  <Trash2 size={14} />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <p className="m-auto max-w-[260px] text-center text-sm text-ink-muted">
              {t("agentStudio.builder.testAgent.empty", "Send a message to start testing this agent's published configuration.")}
            </p>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={cn(
                "max-w-[85%] break-words rounded-2xl px-3 py-2 text-sm",
                m.role === "user"
                  ? "ml-auto bg-accent-blue-500 text-white"
                  : "bg-ink/5 text-ink"
              )}
            >
              {m.content}
            </div>
          ))}
          {sending && (
            <div className="mr-auto max-w-[85%] rounded-2xl bg-ink/5 px-3 py-2 text-sm text-ink-muted">
              {t("agentStudio.builder.testAgent.thinking", "Thinking…")}
            </div>
          )}
        </div>

        {error && <p className="px-4 pb-1 text-xs text-status-danger-text">{error}</p>}

        <div className="flex shrink-0 items-center gap-2 border-t border-ink/10 p-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder={t("agentStudio.builder.testAgent.placeholder", "Type a message…")}
            className="min-w-0 flex-1 px-3.5 py-2.5 text-sm text-ink outline-none rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
          />
          <button
            onClick={send}
            disabled={sending || !input.trim()}
            className="shrink-0 rounded-xl bg-accent-blue-500 p-2.5 text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 max-sm:p-3"
          >
            <Send size={16} />
          </button>
        </div>
          </>
        )}
        </div>
      </div>
    </div>
    </Portal>
  );
}
