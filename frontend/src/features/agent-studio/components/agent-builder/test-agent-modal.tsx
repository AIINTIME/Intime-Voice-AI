"use client";

import { useState } from "react";
import { MessageSquare, Phone, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { testAgentChat, type TestChatMessage } from "@/features/agent-studio/api/agents";
import { VoiceTestPanel } from "./voice-test-panel";
import { useT } from "@/lib/i18n/language-provider";

type Mode = "text" | "voice";

export function TestAgentModal({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("text");
  const [messages, setMessages] = useState<TestChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedVersion, setUsedVersion] = useState<number | null>(null);

  async function send() {
    const text = input.trim();
    if (!text || sending) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setSending(true);
    setError(null);
    try {
      const res = await testAgentChat(agentId, next);
      setMessages([...next, { role: "assistant", content: res.reply }]);
      setUsedVersion(res.usedVersion);
    } catch {
      setError(t("agentStudio.builder.testAgent.failed", "Failed to reach the agent — check the connection and try again."));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex h-[70vh] w-full max-w-lg flex-col rounded-2xl bg-base shadow-2xl dark:bg-[#161B2E]">
        <div className="flex shrink-0 items-start justify-between border-b border-ink/10 p-4 dark:border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-ink dark:text-ink-dark">
              {t("agentStudio.builder.testAgent.title", "Test Agent")}
            </h2>
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {usedVersion
                ? `${t("agentStudio.builder.testAgent.testingVersion", "Testing published")} v${usedVersion}`
                : mode === "text"
                  ? t("agentStudio.builder.testAgent.description", "Text-only test of the published version — no call is placed.")
                  : t("agentStudio.builder.testAgent.voiceDescription", "Voice test of the published version — no phone call is placed.")}
            </p>
          </div>
          <button onClick={onClose} className="text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark">
            <X size={18} />
          </button>
        </div>

        <div className="flex shrink-0 gap-1 border-b border-ink/10 px-4 pt-3 dark:border-white/10">
          {([
            { key: "text" as const, label: t("agentStudio.builder.testAgent.textMode", "Text"), icon: MessageSquare },
            { key: "voice" as const, label: t("agentStudio.builder.testAgent.voiceMode", "Voice"), icon: Phone },
          ]).map((tabDef) => (
            <button
              key={tabDef.key}
              onClick={() => setMode(tabDef.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-sm font-medium transition-colors",
                mode === tabDef.key
                  ? "border-b-2 border-accent-blue-500 text-ink dark:text-ink-dark"
                  : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              )}
            >
              <tabDef.icon size={14} />
              {tabDef.label}
            </button>
          ))}
        </div>

        {mode === "voice" ? (
          <VoiceTestPanel agentId={agentId} />
        ) : (
          <>
        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <p className="mt-8 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.testAgent.empty", "Send a message to start testing this agent's published configuration.")}
            </p>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                m.role === "user"
                  ? "ml-auto bg-accent-blue-500 text-white"
                  : "bg-ink/5 text-ink dark:bg-white/10 dark:text-ink-dark"
              )}
            >
              {m.content}
            </div>
          ))}
          {sending && (
            <div className="mr-auto max-w-[85%] rounded-2xl bg-ink/5 px-3 py-2 text-sm text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
              {t("agentStudio.builder.testAgent.thinking", "Thinking…")}
            </div>
          )}
        </div>

        {error && <p className="px-4 pb-1 text-xs text-status-danger-text dark:text-status-danger">{error}</p>}

        <div className="flex shrink-0 items-center gap-2 border-t border-ink/10 p-3 dark:border-white/10">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder={t("agentStudio.builder.testAgent.placeholder", "Type a message…")}
            className="flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <button
            onClick={send}
            disabled={sending || !input.trim()}
            className="rounded-xl bg-accent-blue-500 p-2.5 text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={16} />
          </button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
