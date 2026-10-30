"use client";

import { useRef } from "react";
import { Bold, Italic, Heading1, Heading2, Heading3, List, ListOrdered, Quote, Code, Link2 } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { Field, LabeledSelect, SectionHeading, SectionHint } from "./shared";

// Agent.primary_language existed as a DB column/API field since the original wizard, but no UI
// anywhere ever actually wrote to it (confirmed 2026-10-30 — it was a genuinely orphaned field,
// always null on every real agent). Restored here as the first real control for it, so the
// Executive Dashboard's "filter by agent language" feature has something real to filter on.
const PRIMARY_LANGUAGE_OPTIONS = [
  { value: "English", label: "English" },
  { value: "Hindi", label: "Hindi" },
  { value: "Bengali", label: "Bengali" },
  { value: "Marathi", label: "Marathi" },
  { value: "Tamil", label: "Tamil" },
  { value: "Telugu", label: "Telugu" },
  { value: "Kannada", label: "Kannada" },
  { value: "Malayalam", label: "Malayalam" },
  { value: "Gujarati", label: "Gujarati" },
  { value: "Punjabi", label: "Punjabi" },
  { value: "Odia", label: "Odia" },
  { value: "Assamese", label: "Assamese" },
  { value: "Urdu", label: "Urdu" },
  { value: "Arabic", label: "Arabic" },
  { value: "Spanish", label: "Spanish" },
  { value: "French", label: "French" },
  { value: "German", label: "German" },
];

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
      <div className="flex shrink-0 flex-col gap-4">
        <SectionHeading>{t("agentStudio.builder.tabs.basicSettings.sectionTitle", "Basic Settings")}</SectionHeading>
        <SectionHint>
          {t(
            "agentStudio.builder.tabs.basicSettings.description",
            "Configure the fundamental settings for your agent including name, status, and main prompt."
          )}
        </SectionHint>

        <Field
          label={t("agentStudio.builder.tabs.basicSettings.primaryLanguage", "Primary Language")}
          hint={t(
            "agentStudio.builder.tabs.basicSettings.primaryLanguageHint",
            "The language this agent primarily speaks. Used to filter dashboard reporting by language."
          )}
        >
          <LabeledSelect
            value={agent.primaryLanguage ?? ""}
            onChange={(v) => onChange({ primaryLanguage: v || null })}
            options={PRIMARY_LANGUAGE_OPTIONS}
            placeholder={t("agentStudio.builder.tabs.basicSettings.primaryLanguagePlaceholder", "Not set")}
          />
        </Field>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex shrink-0 items-center justify-between">
          <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.basicSettings.mainPrompt", "Main Prompt")}
          </label>
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {prompt.length} {t("agentStudio.builder.tabs.basicSettings.chars", "chars")}
          </span>
        </div>

        <div className="mb-1.5 flex shrink-0 flex-wrap items-center gap-0.5 rounded-xl border border-white bg-white/60 px-2 py-1.5 dark:border-white/10 dark:bg-white/5">
          {TOOLBAR.map(({ icon: Icon, title, action }) => (
            <button
              key={title}
              type="button"
              title={title}
              onMouseDown={(e) => e.preventDefault()} // keep the textarea selection alive
              onClick={() => applyMarkdown(action)}
              className="flex h-[30px] w-8 items-center justify-center rounded-lg text-[#34507c] transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-500 dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
            >
              <Icon size={17} />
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
          className="scrollbar-thin min-h-[12rem] w-full flex-1 resize-none rounded-[14px] border border-white bg-white/70 px-[18px] py-4 font-mono text-[13px] leading-[1.7] text-ink shadow-[inset_0_2px_6px_rgba(37,99,235,0.06)] outline-none transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:text-ink-dark dark:shadow-none dark:focus:bg-white/10"
        />
      </div>
    </div>
  );
}
