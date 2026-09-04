"use client";

import { useRef } from "react";
import { Bold, Italic, Heading1, Heading2, Heading3, List, ListOrdered, Quote, Code, Link2 } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { SectionHeading, SectionHint } from "./shared";

/** Formatting actions for the prompt editor.
 *
 *  Markdown rather than rich text on purpose: `systemPrompt` is sent verbatim to the LLM
 *  providers, so it has to stay a plain string — HTML markup would just become noise in the
 *  model's context window.
 */
type MarkdownAction =
  | { kind: "wrap"; before: string; after: string }
  | { kind: "linePrefix"; prefix: string }
  | { kind: "orderedList" };

const TOOLBAR: { icon: typeof Bold; title: string; action: MarkdownAction }[] = [
  { icon: Heading1, title: "Heading 1", action: { kind: "linePrefix", prefix: "# " } },
  { icon: Heading2, title: "Heading 2", action: { kind: "linePrefix", prefix: "## " } },
  { icon: Heading3, title: "Heading 3", action: { kind: "linePrefix", prefix: "### " } },
  { icon: Bold, title: "Bold", action: { kind: "wrap", before: "**", after: "**" } },
  { icon: Italic, title: "Italic", action: { kind: "wrap", before: "_", after: "_" } },
  { icon: Code, title: "Inline code", action: { kind: "wrap", before: "`", after: "`" } },
  { icon: Link2, title: "Link", action: { kind: "wrap", before: "[", after: "](url)" } },
  { icon: List, title: "Bulleted list", action: { kind: "linePrefix", prefix: "- " } },
  { icon: ListOrdered, title: "Numbered list", action: { kind: "orderedList" } },
  { icon: Quote, title: "Quote", action: { kind: "linePrefix", prefix: "> " } },
];

export function BasicSettingsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const promptRef = useRef<HTMLTextAreaElement>(null);

  function applyMarkdown(action: MarkdownAction) {
    const el = promptRef.current;
    if (!el) return;

    const text = agent.systemPrompt ?? "";
    const { selectionStart: start, selectionEnd: end } = el;
    const selected = text.slice(start, end);

    if (action.kind === "wrap") {
      const replacement = `${action.before}${selected}${action.after}`;
      const next = text.slice(0, start) + replacement + text.slice(end);
      onChange({ systemPrompt: next });
      // With no selection, drop the caret between the markers so typing continues inside them.
      const cursor = selected ? start + replacement.length : start + action.before.length;
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(cursor, cursor);
      });
      return;
    }

    // Line-based actions apply to every line the selection touches, so expand to line bounds
    // rather than slicing a line in half.
    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    const lineEndIdx = text.indexOf("\n", end);
    const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
    const lines = text.slice(lineStart, lineEnd).split("\n");

    const replacement =
      action.kind === "orderedList"
        ? lines.map((line, i) => `${i + 1}. ${line}`).join("\n")
        : lines.map((line) => `${action.prefix}${line}`).join("\n");

    const next = text.slice(0, lineStart) + replacement + text.slice(lineEnd);
    onChange({ systemPrompt: next });
    const cursor = lineStart + replacement.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursor, cursor);
    });
  }

  const prompt = agent.systemPrompt ?? "";

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-6">
      <div className="shrink-0">
        <SectionHeading>{t("agentStudio.builder.tabs.basicSettings.sectionTitle", "Basic Settings")}</SectionHeading>
        <SectionHint>
          {t(
            "agentStudio.builder.tabs.basicSettings.description",
            "Configure the fundamental settings for your agent including name, status, and main prompt."
          )}
        </SectionHint>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex shrink-0 items-center justify-between">
          <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.basicSettings.mainPrompt", "Main Prompt")}
          </label>
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {prompt.length} {t("agentStudio.builder.tabs.basicSettings.chars", "chars")}
          </span>
        </div>

        <div className="mb-1.5 flex shrink-0 flex-wrap items-center gap-0.5 rounded-lg bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          {TOOLBAR.map(({ icon: Icon, title, action }) => (
            <button
              key={title}
              type="button"
              title={title}
              onMouseDown={(e) => e.preventDefault()} // keep the textarea selection alive
              onClick={() => applyMarkdown(action)}
              className="rounded-md p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/5 dark:hover:text-ink-dark"
            >
              <Icon size={14} />
            </button>
          ))}
        </div>

        <textarea
          ref={promptRef}
          value={prompt}
          onChange={(e) => onChange({ systemPrompt: e.target.value })}
          placeholder={t(
            "agentStudio.builder.tabs.basicSettings.mainPromptPlaceholder",
            "Describe the agent's role, goals, and constraints…"
          )}
          className="scrollbar-thin min-h-[12rem] w-full flex-1 resize-none rounded-xl bg-base px-4 py-3 font-mono text-sm leading-relaxed text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
        />
      </div>
    </div>
  );
}
