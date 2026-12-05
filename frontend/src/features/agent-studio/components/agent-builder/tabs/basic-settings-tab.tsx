"use client";

import { useRef, useState } from "react";
import { ArrowUp, Bold, Italic, Heading1, Heading2, Heading3, List, ListOrdered, Quote, Code, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { FormSelect } from "@/components/ui/form-select";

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
  // The back-to-top button only shows once the prompt has been scrolled down a little.
  const [scrolledDown, setScrolledDown] = useState(false);

  /** Glide to the start of the prompt in a fixed 450 ms, however long the prompt is (the browser's own smooth scroll slows down with distance). */
  function scrollPromptToTop() {
    const el = promptRef.current;
    if (!el || el.scrollTop === 0) return;
    let reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      /* no matchMedia: animate */
    }
    if (reduce) {
      el.scrollTop = 0;
      return;
    }
    const from = el.scrollTop;
    const startedAt = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - startedAt) / 450);
      el.scrollTop = from * Math.pow(1 - p, 3); // ease-out
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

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
    // The whole tab scrolls (the builder wraps it in a scroll area). It is at least as tall as that area, so the prompt box
    // fills the free height when there is room, and it keeps a usable minimum height, with space below, when there is not.
    <div className="bs-split flex min-h-full flex-col gap-3 p-4 pb-10">
      {/* Heading row: the title and its description. */}
      <div className="flex shrink-0 items-center gap-4 max-sm:flex-wrap max-sm:gap-y-1">
        <h3 className="whitespace-nowrap text-[20px] font-bold tracking-[-0.015em] text-accent-violet-600">
          {t("agentStudio.builder.tabs.basicSettings.sectionTitle", "Basic Settings")}
        </h3>
        <p className="min-w-0 truncate text-[13px] text-[#3d564a] max-sm:basis-full max-sm:whitespace-normal">
          {t(
            "agentStudio.builder.tabs.basicSettings.description",
            "Configure the fundamental settings for your agent including name, status, and main prompt."
          )}
        </p>
      </div>

      {/* Tool bar: Primary Language, the Main Prompt label with its formatting tools, and the character count, with dividers between them.
          One row when the panel is wide (see .bs-sep and .bs-tools in globals.css), wrapping onto more rows when it is not. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white bg-white/60 px-5 py-2.5 max-sm:px-3.5 shadow-[0_6px_16px_rgba(41,123,85,0.06)]">
        <label
          className="flex items-center gap-3 max-sm:w-full"
          title={t(
            "agentStudio.builder.tabs.basicSettings.primaryLanguageHint",
            "The language this agent primarily speaks. Used to filter dashboard reporting by language."
          )}
        >
          <span className="whitespace-nowrap text-[13px] font-bold text-ink">
            {t("agentStudio.builder.tabs.basicSettings.primaryLanguage", "Primary Language")}
          </span>
          <span className="block w-[9.5rem] max-sm:min-w-0 max-sm:flex-1">
            {/* The browser's own list can't be limited in height, so this is the app's dropdown: a fixed-height list that scrolls inside itself,
                drawn dark grey like the system menu it replaces. */}
            <FormSelect
              value={agent.primaryLanguage ?? ""}
              onChange={(v) => onChange({ primaryLanguage: v || null })}
              options={[
                { value: "", label: t("agentStudio.builder.tabs.basicSettings.primaryLanguagePlaceholder", "Not set"), disabled: true },
                ...PRIMARY_LANGUAGE_OPTIONS,
              ]}
              ariaLabel={t("agentStudio.builder.tabs.basicSettings.primaryLanguage", "Primary Language")}
              tone="graphite"
              maxPanelHeight={220}
              className="rounded-xl border border-accent-violet-500/25 bg-white/70 py-1.5 pl-3 pr-2.5 text-[13px] leading-5 text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] aria-expanded:border-accent-violet-500 aria-expanded:bg-white"
            />
          </span>
        </label>
        <span className="bs-sep" aria-hidden="true" />

        {/* Phone (max-sm): two lines after the language row. Line 1 is "Main Prompt" with the character count at the right (order-1, order-2);
            line 2 is all ten tools in one row (order-3). Wider screens keep the single-row layout described above. */}
        <label htmlFor="bs-main-prompt" className="whitespace-nowrap text-[13px] font-bold uppercase tracking-[0.02em] text-ink max-sm:order-1">
          {t("agentStudio.builder.tabs.basicSettings.mainPrompt", "Main Prompt")}
        </label>
        <span className="bs-sep" aria-hidden="true" />

        <div className="bs-tools flex flex-wrap items-center max-sm:order-3 max-sm:w-full max-sm:flex-nowrap">
          {TOOLBAR.map(({ icon: Icon, title, action }) => (
            <button
              key={title}
              type="button"
              title={title}
              aria-label={title}
              onMouseDown={(e) => e.preventDefault()} // keep the textarea selection alive
              onClick={() => applyMarkdown(action)}
              className="bs-tool flex h-[30px] items-center justify-center rounded-lg max-sm:h-9 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 text-[#345746] transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-500"
            >
              <Icon size={17} />
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-4 max-sm:order-2">
          <span className="bs-sep" aria-hidden="true" />
          <span className="whitespace-nowrap text-[13px] font-semibold text-[#577567]">
            {prompt.length} {t("agentStudio.builder.tabs.basicSettings.chars", "chars")}
          </span>
        </div>
      </div>

      <div className="relative flex min-h-[22rem] flex-1 flex-col">
        <textarea
          id="bs-main-prompt"
          ref={promptRef}
          value={prompt}
          onChange={(e) => onChange({ systemPrompt: e.target.value })}
          onScroll={(e) => setScrolledDown(e.currentTarget.scrollTop > 24)}
          placeholder={t(
            "agentStudio.builder.tabs.basicSettings.mainPromptPlaceholder",
            "Describe the agent's role, goals, and constraints…"
          )}
          className="scrollbar-thin min-h-0 w-full flex-1 resize-none rounded-[14px] border border-white bg-white/70 px-[18px] py-4 font-mono text-[13px] leading-[1.7] text-ink shadow-[inset_0_2px_6px_rgba(41,123,85,0.06)] outline-none transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
        />
        {/* Back to the start of the prompt. It sits in the bottom-right corner of the box, clear of the scrollbar, and fades in once the prompt is scrolled. */}
        <button
          type="button"
          onClick={scrollPromptToTop}
          onMouseDown={(e) => e.preventDefault()} // keep the cursor where it is in the prompt
          aria-label={t("agentStudio.builder.tabs.basicSettings.scrollToTop", "Scroll to top")}
          title={t("agentStudio.builder.tabs.basicSettings.scrollToTop", "Scroll to top")}
          tabIndex={scrolledDown ? 0 : -1}
          aria-hidden={!scrolledDown}
          className={cn(
            "absolute bottom-4 right-5 flex h-8 w-8 items-center justify-center rounded-full border border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.34),inset_0_1px_0_rgba(255,255,255,0.45)] transition-[opacity,transform,filter] duration-200 hover:-translate-y-px hover:brightness-105 active:scale-95",
            scrolledDown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0"
          )}
        >
          <ArrowUp size={16} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
