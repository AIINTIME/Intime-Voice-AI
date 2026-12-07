"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Braces,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  EllipsisVertical,
  FileText,
  FlaskConical,
  Globe,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageCircle,
  Play,
  Plus,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { SecondBrainPageHeader } from "@/features/second-brain/components/second-brain-shell";
import { Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/loader";
import { tintStyles, type CategoryTint } from "@mock/agent-studio/categories";
import { agents } from "@mock/agent-studio/agent-studio";
import {
  promptComponents as initialComponents,
  promptComponentTypes,
  clientScopeOptions,
  fmtRelative,
  type PromptComponent,
  type PromptComponentType,
} from "@mock/second-brain/second-brain";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { EditOnly, ReadOnlyScope } from "@/lib/auth/use-access";
import { useAuth } from "@/lib/auth/auth-context";

const PAGE_SIZE = 6;

function revealEditor(ref: { current: HTMLElement | null }) {
  if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
    requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
}
const CONTENT_MAX = 5000;

const typeLabelMeta: Record<PromptComponentType, { key: string; fallback: string }> = {
  "persona-block": { key: "secondBrain.promptBuilder.type.personaBlock", fallback: "Persona Block" },
  guardrail: { key: "secondBrain.promptBuilder.type.guardrail", fallback: "Guardrail" },
  "example-dialogue": { key: "secondBrain.promptBuilder.type.exampleDialogue", fallback: "Example Dialogue" },
  "full-template": { key: "secondBrain.promptBuilder.type.fullTemplate", fallback: "Full Template" },
};

const typeLook: Record<PromptComponentType, { icon: React.ElementType; tint: CategoryTint }> = {
  guardrail: { icon: Shield, tint: "blue" },
  "persona-block": { icon: User, tint: "indigo" },
  "example-dialogue": { icon: MessageCircle, tint: "orange" },
  "full-template": { icon: FileText, tint: "green" },
};

const fieldCls =
  "w-full rounded-[14px] border border-accent-violet-500/25 bg-white/70 px-3.5 py-2.5 text-[14px] text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted/70 focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]";

function TypeChip({ type, label }: { type: PromptComponentType; label: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold", tintStyles[typeLook[type].tint].chip)}>{label}</span>
  );
}

function ScopeChip({ label, global }: { label: string; global: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-violet-500/15 bg-white/60 px-2.5 py-0.5 text-[11.5px] font-medium text-ink-muted">
      <span className={cn("h-1.5 w-1.5 rounded-full", global ? "bg-ink-muted/60" : "bg-accent-violet-500")} />
      {label}
    </span>
  );
}

/** Small ⋮ menu. */
function Menu({ label, items }: { label: string; items: { label: string; icon: React.ElementType; danger?: boolean; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-9 items-center justify-center rounded-[11px] text-[#345746] transition-colors hover:bg-white/70 max-sm:h-10 max-sm:w-10"
      >
        <EllipsisVertical size={17} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <ul role="menu" className="absolute right-0 top-full z-20 mt-1.5 min-w-[170px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl">
            {items.map((it) => (
              <li key={it.label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    it.onSelect();
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors max-sm:min-h-10",
                    it.danger
                      ? "text-status-danger-text hover:bg-status-danger-bg"
                      : "text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
                  )}
                >
                  <it.icon size={14} /> {it.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default function PromptBuilderPage() {
  const t = useT();
  const { user } = useAuth();
  const [components, setComponents] = useState<PromptComponent[]>(initialComponents);
  const [typeFilter, setTypeFilter] = useState<PromptComponentType | "all">("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "global" | string>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [usedByTarget, setUsedByTarget] = useState<PromptComponent | null>(null);

  // Editor: a component id, "new", or null
  const [selectedId, setSelectedId] = useState<string | "new" | null>(initialComponents[0]?.id ?? null);
  const [draftName, setDraftName] = useState(initialComponents[0]?.name ?? "");
  const [draftType, setDraftType] = useState<PromptComponentType>(initialComponents[0]?.type ?? "guardrail");
  const [draftContent, setDraftContent] = useState(initialComponents[0]?.content ?? "");
  const [draftScope, setDraftScope] = useState<string>(initialComponents[0]?.clientId ?? "global");
  const [testInput, setTestInput] = useState("");
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const testRef = useRef<HTMLTextAreaElement>(null);

  // Push to agent
  const [pushTarget, setPushTarget] = useState<PromptComponent | null>(null);
  const [pushSearch, setPushSearch] = useState("");
  const [pushConfirmedAgent, setPushConfirmedAgent] = useState<string | null>(null);

  // On a phone the editor sits below the list, so bring it into view after a pick.
  const editorRef = useRef<HTMLElement>(null);

  const startNew = (seed?: { name: string; type: PromptComponentType; content: string }) => {
    setSelectedId("new");
    setDraftName(seed?.name ?? "");
    setDraftType(seed?.type ?? "guardrail");
    setDraftContent(seed?.content ?? "");
    setDraftScope("global");
    setTestInput("");
    setTestOutput(null);
    revealEditor(editorRef);
  };

  const select = (c: PromptComponent) => {
    setSelectedId(c.id);
    setDraftName(c.name);
    setDraftType(c.type);
    setDraftContent(c.content);
    setDraftScope(c.clientId ?? "global");
    setTestInput("");
    setTestOutput(null);
    revealEditor(editorRef);
  };

  // Receives a hand-off draft from Widgets → Call Script Builder's "Export to Prompt Builder"
  // action. No shared store/backend exists, so the draft is parked in sessionStorage across
  // the navigation and consumed once here.
  useEffect(() => {
    const raw = sessionStorage.getItem("widgets:scriptExportDraft");
    if (!raw) return;
    sessionStorage.removeItem("widgets:scriptExportDraft");
    try {
      const draft = JSON.parse(raw) as { name: string; type: PromptComponentType; content: string; clientLabel: string };
      startNew({ name: draft.name, type: draft.type, content: draft.content });
    } catch {
      // malformed draft — ignore, editor just doesn't pre-fill
    }
  }, []);

  const filtered = useMemo(
    () =>
      components.filter((c) => {
        if (typeFilter !== "all" && c.type !== typeFilter) return false;
        if (scopeFilter === "global" && c.clientId !== null) return false;
        if (scopeFilter !== "all" && scopeFilter !== "global" && c.clientId !== scopeFilter) return false;
        if (search && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      }),
    [components, typeFilter, scopeFilter, search]
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const editing = selectedId && selectedId !== "new" ? (components.find((c) => c.id === selectedId) ?? null) : null;
  const isNew = selectedId === "new";
  const scopeLabel = (id: string | null) => (id ? (clientScopeOptions.find((o) => o.value === id)?.label ?? id) : t("secondBrain.promptBuilder.global", "Global"));

  const handleSave = () => {
    if (!draftName.trim() || !draftContent.trim()) return;
    const clientId = draftScope === "global" ? null : draftScope;
    const clientLabel = clientId ? scopeLabel(clientId) : null;
    if (editing) {
      setComponents((prev) =>
        prev.map((c) =>
          c.id === editing.id
            ? { ...c, name: draftName.trim(), type: draftType, content: draftContent.trim(), clientId, clientLabel, updatedAt: new Date().toISOString() }
            : c
        )
      );
    } else {
      const created: PromptComponent = {
        id: `pc_${Date.now()}`,
        name: draftName.trim(),
        type: draftType,
        content: draftContent.trim(),
        clientId,
        clientLabel,
        usedByAgentIds: [],
        createdBy: user?.name ?? "",
        updatedAt: new Date().toISOString(),
      };
      setComponents((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setPage(1);
    }
  };

  const handleDelete = (id: string) => {
    const remaining = components.filter((c) => c.id !== id);
    setComponents(remaining);
    if (selectedId === id) {
      if (remaining[0]) select(remaining[0]);
      else setSelectedId(null);
    }
  };

  const runTest = () => {
    if (!testInput.trim()) return;
    setTesting(true);
    setTestOutput(null);
    setTimeout(() => {
      setTesting(false);
      setTestOutput(
        `Simulated response applying "${draftName || "this component"}":\n\n"${testInput.trim()}" is acknowledged, then handled per the block's instructions above — this is an isolated sanity check, not a full conversation.`
      );
    }, 900);
  };

  const openPush = (c: PromptComponent) => {
    setPushTarget(c);
    setPushSearch("");
    setPushConfirmedAgent(null);
  };

  const filteredAgents = useMemo(() => agents.filter((a) => a.name.toLowerCase().includes(pushSearch.toLowerCase())), [pushSearch]);

  const handlePush = (agentId: string, agentName: string) => {
    if (!pushTarget) return;
    setComponents((prev) =>
      prev.map((c) => (c.id === pushTarget.id && !c.usedByAgentIds.includes(agentId) ? { ...c, usedByAgentIds: [...c.usedByAgentIds, agentId] } : c))
    );
    setPushConfirmedAgent(agentName);
  };

  const usedByAgentNames = (ids: string[]) => ids.map((id) => agents.find((a) => a.id === id)?.name ?? id);

  // Markdown-style formatting for the content box.
  const format = (before: string, after = before, linePrefix?: string) => {
    const el = contentRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = draftContent.slice(a, b);
    let next: string;
    let caret: number;
    if (linePrefix) {
      const lineStart = draftContent.lastIndexOf("\n", a - 1) + 1;
      next = draftContent.slice(0, lineStart) + linePrefix + draftContent.slice(lineStart);
      caret = b + linePrefix.length;
    } else {
      next = draftContent.slice(0, a) + before + (sel || "text") + after + draftContent.slice(b);
      caret = a + before.length + (sel || "text").length + after.length;
    }
    if (next.length > CONTENT_MAX) return;
    setDraftContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  const applyFormat = (kind: "bold" | "italic" | "ul" | "ol" | "link" | "var") => {
    if (kind === "bold") format("**");
    else if (kind === "italic") format("*");
    else if (kind === "ul") format("", "", "- ");
    else if (kind === "ol") format("", "", "1. ");
    else if (kind === "link") format("[", "](https://)");
    else format("{{", "}}");
  };

  const toolbar = [
    { icon: Bold, label: "Bold", kind: "bold" },
    { icon: Italic, label: "Italic", kind: "italic" },
    { icon: List, label: "Bulleted list", kind: "ul" },
    { icon: ListOrdered, label: "Numbered list", kind: "ol" },
    { icon: Link2, label: "Link", kind: "link" },
    { icon: Braces, label: "Variable", kind: "var" },
  ] as const;

  const typeOptions = promptComponentTypes.map((pt) => ({ label: t(typeLabelMeta[pt.value].key, typeLabelMeta[pt.value].fallback), value: pt.value }));
  const HeaderTypeIcon = typeLook[draftType].icon;

  return (
    <>
      <SecondBrainPageHeader
        title={t("secondBrain.promptBuilder.title", "Prompt Builder")}
        subtitle={t("secondBrain.promptBuilder.subtitle", "Create, manage, and test reusable prompt components for your agents.")}
        icon={<Sparkles size={24} />}
      />

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2.5 sm:p-3 lg:flex-row lg:gap-4 lg:overflow-visible lg:p-4">
        {/* ---- components list ---- */}
        <aside className="glass-card flex w-[500px] shrink-0 flex-col gap-3 p-4 max-2xl:w-[420px] max-xl:w-[360px] max-lg:max-h-[60dvh] max-lg:w-full max-sm:p-3">
          <div className="flex items-center gap-2.5 max-sm:flex-wrap">
            <div className="relative min-w-0 flex-1 max-sm:basis-[40%]">
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as PromptComponentType | "all");
                  setPage(1);
                }}
                aria-label="Type filter"
                className="glass-pill h-11 w-full cursor-pointer appearance-none rounded-[14px] pl-3.5 pr-9 text-[13.5px] font-medium text-ink outline-none"
              >
                <option value="all">{t("secondBrain.promptBuilder.allTypes", "All types")}</option>
                {typeOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            </div>
            <div className="relative min-w-0 flex-1 max-sm:basis-[40%]">
              <select
                value={scopeFilter}
                onChange={(e) => {
                  setScopeFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Scope filter"
                className="glass-pill h-11 w-full cursor-pointer appearance-none rounded-[14px] pl-3.5 pr-9 text-[13.5px] font-medium text-ink outline-none"
              >
                <option value="all">{t("secondBrain.promptBuilder.allScopes", "All scopes")}</option>
                <option value="global">{t("secondBrain.promptBuilder.global", "Global")}</option>
                {clientScopeOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            </div>
            <EditOnly sub="second_brain.prompt_builder">
            <button
              type="button"
              onClick={() => startNew()}
              className="flex h-11 shrink-0 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 max-sm:w-full max-sm:justify-center"
            >
              <Plus size={16} /> {t("secondBrain.promptBuilder.newComponent", "New Component")}
            </button>
            </EditOnly>
          </div>

          <label className="glass-pill flex h-11 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t("secondBrain.promptBuilder.searchPlaceholder", "Search components...")}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>

          <ul className="scrollbar-thin -mx-1 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto px-1 py-1">
            {pageItems.length === 0 && (
              <li className="px-3 py-10 text-center text-sm text-ink-muted">
                {t("secondBrain.promptBuilder.noResults", "No components match this filter.")}
              </li>
            )}
            {pageItems.map((c) => {
              const look = typeLook[c.type];
              const selected = c.id === selectedId;
              return (
                <li key={c.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => select(c)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        select(c);
                      }
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-3.5 rounded-2xl border p-3 transition-all duration-200",
                      selected
                        ? "border-accent-violet-500/45 bg-[linear-gradient(90deg,rgba(41,123,85,0.14),rgba(45,180,110,0.06))] shadow-[0_6px_18px_rgba(41,123,85,0.12)]"
                        : "border-white/80 bg-white/55 hover:-translate-y-px hover:bg-white/80"
                    )}
                  >
                    <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]", tintStyles[look.tint].soft)}>
                      <look.icon size={22} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-bold text-ink" title={c.name}>
                        {c.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <TypeChip type={c.type} label={t(typeLabelMeta[c.type].key, typeLabelMeta[c.type].fallback)} />
                        <ScopeChip label={c.clientLabel ?? t("secondBrain.promptBuilder.global", "Global")} global={!c.clientId} />
                      </div>
                      <p className="mt-1 text-[12px] text-ink-muted">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setUsedByTarget(c);
                          }}
                          className="hover:text-accent-violet-600 hover:underline max-sm:-my-3 max-sm:inline-block max-sm:py-3"
                        >
                          {t("secondBrain.promptBuilder.usedByPrefix", "Used by")} {c.usedByAgentIds.length} {c.usedByAgentIds.length === 1 ? t("secondBrain.promptBuilder.agent", "agent") : t("secondBrain.promptBuilder.agentsLower", "agents")}
                        </button>
                        {" • "}
                        {t("secondBrain.promptBuilder.edited", "Edited")} {fmtRelative(c.updatedAt)}
                      </p>
                    </div>
                    <EditOnly sub="second_brain.prompt_builder">
                      <Menu
                        label={t("secondBrain.promptBuilder.moreOptions", "More options")}
                        items={[
                          { label: t("common.edit", "Edit"), icon: FileText, onSelect: () => select(c) },
                          { label: t("secondBrain.promptBuilder.pushToAgent", "Push to Agent"), icon: Send, onSelect: () => openPush(c) },
                          { label: t("common.delete", "Delete"), icon: Trash2, danger: true, onSelect: () => handleDelete(c.id) },
                        ]}
                      />
                    </EditOnly>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-accent-violet-500/10 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1}
                aria-label="Previous page"
                className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/70 disabled:opacity-40 max-sm:h-10 max-sm:w-10"
              >
                <ChevronLeft size={17} />
              </button>
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  aria-current={n === currentPage ? "page" : undefined}
                  className={cn(
                    "h-9 min-w-9 rounded-[10px] px-2 text-[13.5px] font-semibold transition-all max-sm:h-10 max-sm:min-w-10",
                    n === currentPage
                      ? "bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.32)]"
                      : "text-ink hover:bg-white/70"
                  )}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
                disabled={currentPage === pageCount}
                aria-label="Next page"
                className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/70 disabled:opacity-40 max-sm:h-10 max-sm:w-10"
              >
                <ChevronRight size={17} />
              </button>
            </div>
            <span className="text-[13px] text-ink-muted">
              {filtered.length} {filtered.length === 1 ? t("secondBrain.promptBuilder.component", "component") : t("secondBrain.promptBuilder.components", "components")}
            </span>
          </div>
        </aside>

        {/* ---- editor ---- */}
        <section ref={editorRef} className="glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden max-lg:flex-none max-lg:overflow-visible">
          {selectedId ? (
            <ReadOnlyScope sub="second_brain.prompt_builder">
            <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3.5 max-lg:flex-none max-lg:overflow-visible sm:p-5">
              <header className="flex flex-wrap items-center gap-4">
                <span className={cn("flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-[18px] border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]", tintStyles[typeLook[draftType].tint].soft)}>
                  <HeaderTypeIcon size={28} />
                </span>
                <div className="min-w-0 flex-1 basis-[160px] sm:basis-[240px]">
                  <h2 className="truncate font-display text-[22px] font-bold tracking-[-0.02em] text-ink max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere]">
                    {draftName || t("secondBrain.promptBuilder.newComponent", "New Component")}
                  </h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <TypeChip type={draftType} label={t(typeLabelMeta[draftType].key, typeLabelMeta[draftType].fallback)} />
                    <ScopeChip label={scopeLabel(draftScope === "global" ? null : draftScope)} global={draftScope === "global"} />
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-ink-muted">
                    {editing
                      ? `${t("secondBrain.promptBuilder.usedByPrefix", "Used by")} ${editing.usedByAgentIds.length} ${editing.usedByAgentIds.length === 1 ? "agent" : "agents"} • ${t("secondBrain.promptBuilder.lastEdited", "Last edited")} ${fmtRelative(editing.updatedAt)}`
                      : t("secondBrain.promptBuilder.unsaved", "Not saved yet")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 max-sm:w-full max-sm:flex-wrap">
                  {editing && (
                    <Menu
                      label={t("secondBrain.promptBuilder.moreOptions", "More options")}
                      items={[
                        { label: t("secondBrain.promptBuilder.pushToAgent", "Push to Agent"), icon: Send, onSelect: () => openPush(editing) },
                        { label: t("common.delete", "Delete"), icon: Trash2, danger: true, onSelect: () => handleDelete(editing.id) },
                      ]}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => testRef.current?.focus()}
                    className="flex h-11 items-center gap-2.5 rounded-[14px] border border-white bg-white/80 px-5 text-[13.5px] max-sm:flex-1 max-sm:justify-center max-sm:gap-2 max-sm:whitespace-nowrap max-sm:px-3 max-sm:[&>svg]:hidden font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.08)] transition-colors hover:bg-white"
                  >
                    <Play size={16} /> {t("secondBrain.promptBuilder.test", "Test")}
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!draftName.trim() || !draftContent.trim()}
                    className="h-11 rounded-[14px] border border-white/35 bg-gradient-accent px-5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50 max-sm:flex-1 max-sm:whitespace-nowrap max-sm:px-3"
                  >
                    {isNew ? t("secondBrain.promptBuilder.saveComponent", "Save Component") : t("secondBrain.promptBuilder.saveChanges", "Save Changes")}
                  </button>
                </div>
              </header>

              {/* facts */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="flex items-center gap-3 rounded-2xl border border-white bg-white/55 p-3.5">
                  <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
                    <Globe size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] text-ink-muted">{t("secondBrain.promptBuilder.scope", "Scope")}</p>
                    <div className="relative">
                      <select
                        value={draftScope}
                        onChange={(e) => setDraftScope(e.target.value)}
                        aria-label="Scope"
                        className="w-full cursor-pointer appearance-none bg-transparent pr-5 text-[14px] font-semibold text-ink outline-none"
                      >
                        <option value="global">{t("secondBrain.promptBuilder.global", "Global")}</option>
                        {clientScopeOptions.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={14} className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-ink-muted" />
                    </div>
                  </div>
                </div>
                {[
                  { icon: Users, label: t("secondBrain.promptBuilder.usedByTitle", "Used By"), value: `${editing?.usedByAgentIds.length ?? 0} ${(editing?.usedByAgentIds.length ?? 0) === 1 ? "agent" : "agents"}` },
                  { icon: CalendarClock, label: t("secondBrain.promptBuilder.lastEdited", "Last Edited"), value: editing ? fmtRelative(editing.updatedAt) : "—" },
                  { icon: User, label: t("secondBrain.promptBuilder.createdBy", "Created By"), value: editing?.createdBy ?? "Mainak Chaudhuri" },
                ].map((f) => (
                  <div key={f.label} className="flex items-center gap-3 rounded-2xl border border-white bg-white/55 p-3.5">
                    <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
                      <f.icon size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] text-ink-muted">{f.label}</p>
                      <p className="truncate text-[14px] font-semibold text-ink">{f.value}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.6fr_1fr]">
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-ink">{t("secondBrain.promptBuilder.componentName", "Component Name")}</label>
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={t("secondBrain.promptBuilder.namePlaceholder", "e.g. Confirm Program Before Fees")}
                    autoComplete="off"
                    className={cn(fieldCls, "h-12 py-0")}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-ink">{t("secondBrain.promptBuilder.componentType", "Component Type")}</label>
                  <div className="relative">
                    <HeaderTypeIcon size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-accent-violet-600" />
                    <select
                      value={draftType}
                      onChange={(e) => setDraftType(e.target.value as PromptComponentType)}
                      className={cn(fieldCls, "h-12 cursor-pointer appearance-none py-0 pl-10 pr-10")}
                    >
                      {typeOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[13.5px] font-semibold text-ink">{t("secondBrain.promptBuilder.promptContent", "Prompt Content")}</label>
                <div className="overflow-hidden rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow] focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
                  <textarea
                    ref={contentRef}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    maxLength={CONTENT_MAX}
                    rows={7}
                    placeholder={t("secondBrain.promptBuilder.contentPlaceholder", "Write the reusable instruction block…")}
                    className="scrollbar-thin block min-h-[150px] w-full resize-y bg-transparent px-4 py-3 text-[14px] leading-relaxed text-ink outline-none placeholder:text-ink-muted/70"
                  />
                  <div className="flex flex-wrap items-center gap-1 border-t border-accent-violet-500/10 px-2.5 py-1.5">
                    {toolbar.map((b) => (
                      <button
                        key={b.label}
                        type="button"
                        title={b.label}
                        aria-label={b.label}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyFormat(b.kind)}
                        className="flex h-8 w-9 items-center justify-center rounded-lg text-[#345746] max-sm:h-10 max-sm:w-10 transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-500"
                      >
                        <b.icon size={16} />
                      </button>
                    ))}
                    <span className="ml-auto pr-2 text-[12.5px] text-ink-muted">
                      {draftContent.length}/{CONTENT_MAX}
                    </span>
                  </div>
                </div>
              </div>

              {/* test panel */}
              <div className="rounded-[18px] border border-accent-violet-500/15 bg-accent-violet-500/[0.05] p-4">
                <div className="flex items-center gap-3">
                  <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px]">
                    <FlaskConical size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-ink">{t("secondBrain.promptBuilder.testComponent", "Test This Component")}</p>
                    <p className="text-[12.5px] text-ink-muted">
                      {t("secondBrain.promptBuilder.testComponentHint", "Send a sample turn through just this block — not a full agent conversation.")}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-stretch gap-3 max-sm:flex-col">
                  <textarea
                    ref={testRef}
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    rows={2}
                    placeholder={t("secondBrain.promptBuilder.testInputPlaceholder", "e.g. How much does the MBA program cost?")}
                    className={cn(fieldCls, "scrollbar-thin min-w-0 flex-1 resize-none")}
                  />
                  <button
                    type="button"
                    onClick={runTest}
                    disabled={!testInput.trim() || testing}
                    className="flex shrink-0 items-center gap-2.5 self-center rounded-[14px] border border-white/35 bg-gradient-accent px-5 py-3 text-[13.5px] max-sm:min-h-11 max-sm:justify-center max-sm:self-stretch font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
                  >
                    {testing ? <Spinner size={15} className="!border-white/30 !border-t-white" /> : <Play size={16} />}
                    {testing ? t("secondBrain.promptBuilder.running", "Running…") : t("secondBrain.promptBuilder.runTestTurn", "Run Test Turn")}
                  </button>
                </div>
                {testOutput && (
                  <div className="mt-3 whitespace-pre-wrap rounded-xl border border-white bg-white/70 p-3 text-[13px] leading-relaxed text-ink">
                    {testOutput}
                  </div>
                )}
              </div>
            </div>
            </ReadOnlyScope>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <span className="glass-tile flex h-16 w-16 items-center justify-center rounded-[20px]">
                <Sparkles size={28} />
              </span>
              <p className="text-[15px] font-semibold text-ink">{t("secondBrain.promptBuilder.noneSelected", "No component selected")}</p>
              <EditOnly sub="second_brain.prompt_builder">
              <button
                type="button"
                onClick={() => startNew()}
                className="mt-1 flex h-11 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36)] transition-all hover:-translate-y-px hover:brightness-105"
              >
                <Plus size={16} /> {t("secondBrain.promptBuilder.newComponent", "New Component")}
              </button>
              </EditOnly>
            </div>
          )}
        </section>
      </div>

      {/* Used By drawer */}
      <Drawer open={!!usedByTarget} onClose={() => setUsedByTarget(null)} title={t("secondBrain.promptBuilder.usedByTitle", "Used By")} subtitle={usedByTarget?.name} width="w-[420px]">
        {usedByTarget && (
          <div className="flex flex-col gap-2 px-4 py-5 sm:px-6">
            {usedByAgentNames(usedByTarget.usedByAgentIds).length === 0 ? (
              <p className="text-sm text-ink-muted">{t("secondBrain.promptBuilder.noAgentsAttached", "Not yet attached to any agent.")}</p>
            ) : (
              usedByAgentNames(usedByTarget.usedByAgentIds).map((name) => (
                <div key={name} className="rounded-xl border border-white bg-white/60 px-3 py-2.5 text-sm text-ink">
                  {name}
                </div>
              ))
            )}
          </div>
        )}
      </Drawer>

      {pushTarget && (
        <PushToAgentModal
          component={pushTarget}
          search={pushSearch}
          onSearch={setPushSearch}
          filteredAgents={filteredAgents}
          confirmedAgent={pushConfirmedAgent}
          onPush={handlePush}
          onClose={() => setPushTarget(null)}
        />
      )}
    </>
  );
}

function PushToAgentModal({
  component,
  search,
  onSearch,
  filteredAgents,
  confirmedAgent,
  onPush,
  onClose,
}: {
  component: PromptComponent;
  search: string;
  onSearch: (v: string) => void;
  filteredAgents: { id: string; name: string }[];
  confirmedAgent: string | null;
  onPush: (agentId: string, agentName: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Modal
      open={true}
      onClose={onClose}
      title={confirmedAgent ? t("secondBrain.promptBuilder.addedToDraft", "Added to Draft") : t("secondBrain.promptBuilder.pushToAgent", "Push to Agent")}
      subtitle={component.name}
      width="max-w-md"
      footer={
        <button
          onClick={onClose}
          className="h-11 rounded-[14px] border border-white/35 bg-gradient-accent px-6 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all hover:-translate-y-px hover:brightness-105"
        >
          {t("secondBrain.promptBuilder.done", "Done")}
        </button>
      }
    >
      {confirmedAgent ? (
        <p className="text-sm text-ink">
          {t("secondBrain.promptBuilder.addedToPrefix", "Added to")} <span className="font-semibold">{confirmedAgent}</span> {t("secondBrain.promptBuilder.addedToSuffix", "draft — this still needs to pass regression before it's live.")}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={t("secondBrain.promptBuilder.searchAgentsPlaceholder", "Search agents…")}
            autoFocus
            autoComplete="off"
            className={fieldCls}
          />
          <div className="scrollbar-thin flex max-h-72 flex-col gap-1 overflow-y-auto">
            {filteredAgents.map((a) => (
              <button
                key={a.id}
                onClick={() => onPush(a.id, a.name)}
                className="flex min-h-10 items-center justify-between rounded-[10px] px-3 py-2.5 text-left text-sm text-ink transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
              >
                {a.name}
              </button>
            ))}
            {filteredAgents.length === 0 && (
              <p className="px-3 py-4 text-center text-sm text-ink-muted">{t("secondBrain.promptBuilder.noAgentsMatch", "No agents match.")}</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
