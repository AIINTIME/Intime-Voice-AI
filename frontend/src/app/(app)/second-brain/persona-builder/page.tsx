"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { EllipsisVertical, FileText, FlaskConical, MessageCircle, Mic, Play, Plus, Search, Trash2, User, Users, X } from "lucide-react";
import { SecondBrainPageHeader } from "@/features/second-brain/components/second-brain-shell";
import { Drawer } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/loader";
import { agents } from "@mock/agent-studio/agent-studio";
import { personas as initialPersonas, fmtRelative, type Persona } from "@mock/second-brain/second-brain";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { EditOnly, ReadOnlyScope } from "@/lib/auth/use-access";

const DISCLOSURE_MAX = 5000;
const ROW_ICONS = [User, FileText, MessageCircle];

const fieldCls =
  "w-full rounded-[14px] border border-accent-violet-500/25 bg-white/70 px-3.5 py-2.5 text-[14px] text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted/70 focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]";

const toneChipCls =
  "inline-flex items-center gap-1.5 rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-3 py-1 text-[12.5px] font-medium text-accent-violet-600";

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
          <ul role="menu" className="absolute right-0 top-full z-20 mt-1.5 min-w-[160px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl">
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

/** A list of text rows with remove buttons and a dashed "add" row that turns into an input. */
function ListEditor({
  label,
  items,
  onChange,
  addLabel,
  placeholder,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  addLabel: string;
  placeholder: string;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const commit = () => {
    if (draft.trim()) onChange([...items, draft.trim()]);
    setDraft("");
    setAdding(false);
  };

  return (
    <div className="min-w-0">
      <label className="mb-1.5 block text-[13.5px] font-semibold text-ink">{label}</label>
      <div className="flex flex-col gap-2">
        {items.map((item, i) => (
          <div
            key={`${item}-${i}`}
            className="flex items-center justify-between gap-2 rounded-[12px] border border-accent-violet-500/20 bg-white/70 px-3.5 py-2 text-[13.5px] text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.04)]"
          >
            <span className="min-w-0 truncate max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere]" title={item}>
              {item}
            </span>
            <button
              type="button"
              aria-label={`Remove ${item}`}
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text max-sm:-my-1.5 max-sm:-mr-1.5 max-sm:h-10 max-sm:w-10"
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {adding ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                setDraft("");
                setAdding(false);
              }
            }}
            onBlur={commit}
            placeholder={placeholder}
            autoComplete="off"
            className={cn(fieldCls, "py-2 text-[13.5px]")}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-10 items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-dashed border-accent-violet-500/35 bg-white/40 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:border-accent-violet-500 hover:bg-accent-violet-500/10"
          >
            <Plus size={15} /> {addLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function ToneEditor({ items, onChange, label, addLabel }: { items: string[]; onChange: (items: string[]) => void; label: string; addLabel: string }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const commit = () => {
    if (draft.trim()) onChange([...items, draft.trim()]);
    setDraft("");
    setAdding(false);
  };

  return (
    <div>
      <label className="mb-1.5 block text-[13.5px] font-semibold text-ink">{label}</label>
      <div className="flex min-h-[52px] flex-wrap items-center gap-2 rounded-[14px] border border-accent-violet-500/25 bg-white/70 px-3 py-2 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)]">
        {items.map((tone, i) => (
          <span key={`${tone}-${i}`} className={toneChipCls}>
            {tone}
            <button type="button" aria-label={`Remove ${tone}`} onClick={() => onChange(items.filter((_, idx) => idx !== i))} className="rounded-full p-0.5 hover:bg-accent-violet-500/20 max-sm:-my-2 max-sm:-mr-2 max-sm:p-3">
              <X size={12} />
            </button>
          </span>
        ))}
        {adding ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                setDraft("");
                setAdding(false);
              }
            }}
            onBlur={commit}
            placeholder="e.g. Calm"
            autoComplete="off"
            className="h-8 w-32 max-sm:h-10 rounded-full border border-accent-violet-500/40 bg-white px-3 text-[13px] text-ink outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-8 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-accent-violet-500/40 px-3 max-sm:h-10 text-[12.5px] font-semibold text-accent-violet-600 transition-colors hover:bg-accent-violet-500/10"
          >
            <Plus size={13} /> {addLabel}
          </button>
        )}
      </div>
    </div>
  );
}

const blankPersona = (): Persona => ({
  id: `per_${Date.now()}`,
  name: "",
  toneDescriptors: [],
  voiceGuidelines: { dos: [], donts: [], samplePhrases: [], aiDisclosureText: "" },
  linkedTtsVoiceLabel: null,
  usedByAgentIds: [],
  updatedAt: new Date().toISOString(),
});

export default function PersonaBuilderPage() {
  const t = useT();
  const [personas, setPersonas] = useState<Persona[]>(initialPersonas);
  const [search, setSearch] = useState("");
  const [usedByTarget, setUsedByTarget] = useState<Persona | null>(null);

  // draft is the persona being edited; isNew means it hasn't been added to the list yet
  const [draft, setDraft] = useState<Persona | null>(initialPersonas[0] ? structuredClone(initialPersonas[0]) : null);
  const [isNew, setIsNew] = useState(false);

  const [testInput, setTestInput] = useState("");
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const filtered = useMemo(() => personas.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())), [personas, search]);

  // On a phone the editor sits below the list, so bring it into view after a pick.
  const editorRef = useRef<HTMLElement>(null);
  const revealEditor = () => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  const select = (p: Persona) => {
    setDraft(structuredClone(p));
    setIsNew(false);
    setTestInput("");
    setTestOutput(null);
    revealEditor();
  };

  const startNew = () => {
    setDraft(blankPersona());
    setIsNew(true);
    setTestInput("");
    setTestOutput(null);
    revealEditor();
  };

  const saved = !isNew && draft ? personas.find((p) => p.id === draft.id) : undefined;
  const canSave = !!draft && draft.name.trim().length > 0 && draft.voiceGuidelines.aiDisclosureText.trim().length > 0;

  const handleSave = () => {
    if (!draft || !canSave) return;
    const next = { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() };
    if (isNew) {
      setPersonas((prev) => [next, ...prev]);
      setIsNew(false);
    } else {
      setPersonas((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    }
    setDraft(next);
  };

  const handleDelete = (id: string) => {
    const remaining = personas.filter((p) => p.id !== id);
    setPersonas(remaining);
    if (draft?.id === id) {
      if (remaining[0]) select(remaining[0]);
      else setDraft(null);
    }
  };

  const runTest = () => {
    if (!draft || !testInput.trim()) return;
    setTesting(true);
    setTestOutput(null);
    setTimeout(() => {
      setTesting(false);
      const tone = draft.toneDescriptors.length ? draft.toneDescriptors.join(", ").toLowerCase() : "neutral";
      setTestOutput(
        `Simulated reply as "${draft.name || "this persona"}" (${tone}):\n\n"${draft.voiceGuidelines.aiDisclosureText || "…"}"\n\nThen responds to "${testInput.trim()}" following the do's and don'ts above — this is an isolated sanity check, not a full conversation.`
      );
    }, 900);
  };

  const usedByAgentNames = (ids: string[]) => ids.map((id) => agents.find((a) => a.id === id)?.name ?? id);
  const agentCount = (n: number) => `${n} ${n === 1 ? t("secondBrain.personaBuilder.agent", "agent") : t("secondBrain.personaBuilder.agentsLower", "agents")}`;

  return (
    <>
      <SecondBrainPageHeader
        title={t("secondBrain.personaBuilder.title", "Persona Builder")}
        subtitle={t("secondBrain.personaBuilder.subtitle", "Create, manage, and test reusable agent personas.")}
        icon={<Users size={24} />}
      />

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2.5 sm:p-3 lg:flex-row lg:gap-4 lg:overflow-visible lg:p-4">
        {/* ---- personas list ---- */}
        <aside className="glass-card flex w-[460px] shrink-0 flex-col gap-3.5 p-4 max-2xl:w-[400px] max-xl:w-[350px] max-lg:max-h-[40dvh] max-lg:w-full max-sm:p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[20px] font-bold tracking-[-0.02em] text-ink">{t("secondBrain.personaBuilder.personas", "Personas")}</h2>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">
                {t("secondBrain.personaBuilder.personasHint", "Manage and reuse personas across your agents.")}
              </p>
            </div>
            <EditOnly sub="second_brain.persona_builder">
              <button
                type="button"
                onClick={startNew}
                className="flex h-11 shrink-0 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105"
              >
                <Plus size={16} /> {t("secondBrain.personaBuilder.newPersona", "New Persona")}
              </button>
            </EditOnly>
          </div>

          <label className="glass-pill flex h-11 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("secondBrain.personaBuilder.searchPlaceholder", "Search personas...")}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>

          <ul className="scrollbar-thin -mx-1 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto px-1 py-1">
            {filtered.length === 0 && (
              <li className="px-3 py-10 text-center text-sm text-ink-muted">{t("secondBrain.personaBuilder.noResults", "No personas match this search.")}</li>
            )}
            {filtered.map((p, i) => {
              const Icon = ROW_ICONS[i % ROW_ICONS.length];
              const selected = !isNew && draft?.id === p.id;
              return (
                <li key={p.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => select(p)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        select(p);
                      }
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-3.5 rounded-2xl border p-3 transition-all duration-200",
                      selected
                        ? "border-accent-violet-500/45 bg-[linear-gradient(90deg,rgba(41,123,85,0.14),rgba(45,180,110,0.06))] shadow-[0_6px_18px_rgba(41,123,85,0.12)]"
                        : "border-white/80 bg-white/55 hover:-translate-y-px hover:bg-white/80"
                    )}
                  >
                    <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]">
                      <Icon size={22} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-bold text-ink" title={p.name}>
                        {p.name}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {p.toneDescriptors.slice(0, 3).map((tone) => (
                          <span key={tone} className="rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-violet-600">
                            {tone}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 text-[12px] text-ink-muted">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setUsedByTarget(p);
                          }}
                          className="hover:text-accent-violet-600 hover:underline max-sm:-my-3 max-sm:inline-block max-sm:py-3"
                        >
                          {t("secondBrain.personaBuilder.usedByShort", "Used by")} {agentCount(p.usedByAgentIds.length)}
                        </button>
                        {" • "}
                        {t("secondBrain.personaBuilder.edited", "Edited")} {fmtRelative(p.updatedAt)}
                      </p>
                    </div>
                    <EditOnly sub="second_brain.persona_builder">
                      <Menu
                        label={t("secondBrain.personaBuilder.moreOptions", "More options")}
                        items={[
                          { label: t("common.edit", "Edit"), icon: FileText, onSelect: () => select(p) },
                          { label: t("common.delete", "Delete"), icon: Trash2, danger: true, onSelect: () => handleDelete(p.id) },
                        ]}
                      />
                    </EditOnly>
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* ---- editor ---- */}
        <section ref={editorRef} className="glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden max-lg:flex-none max-lg:overflow-visible">
          {draft ? (
            <ReadOnlyScope sub="second_brain.persona_builder">
            <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3.5 max-lg:flex-none max-lg:overflow-visible sm:p-5">
              <header className="flex flex-wrap items-center gap-4">
                <span className="glass-tile flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-[18px]">
                  <User size={28} />
                </span>
                <div className="min-w-0 flex-1 basis-[160px] sm:basis-[240px]">
                  <h2 className="truncate font-display text-[22px] font-bold tracking-[-0.02em] text-ink max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere]">
                    {draft.name || t("secondBrain.personaBuilder.newPersona", "New Persona")}
                  </h2>
                  {draft.toneDescriptors.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {draft.toneDescriptors.map((tone) => (
                        <span key={tone} className="rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-violet-600">
                          {tone}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="mt-1.5 text-[12.5px] text-ink-muted">
                    {saved
                      ? `${t("secondBrain.personaBuilder.usedByShort", "Used by")} ${agentCount(saved.usedByAgentIds.length)} • ${t("secondBrain.personaBuilder.lastEdited", "Last edited")} ${fmtRelative(saved.updatedAt)}`
                      : t("secondBrain.personaBuilder.unsaved", "Not saved yet")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 max-sm:w-full max-sm:flex-wrap">
                  {saved && (
                    <Menu
                      label={t("secondBrain.personaBuilder.moreOptions", "More options")}
                      items={[{ label: t("common.delete", "Delete"), icon: Trash2, danger: true, onSelect: () => handleDelete(saved.id) }]}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => document.getElementById("persona-test-input")?.focus()}
                    className="flex h-11 items-center gap-2.5 rounded-[14px] border border-white bg-white/80 px-5 text-[13.5px] max-sm:flex-1 max-sm:justify-center max-sm:gap-2 max-sm:whitespace-nowrap max-sm:px-3 max-sm:[&>svg]:hidden font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.08)] transition-colors hover:bg-white"
                  >
                    <Play size={16} /> {t("secondBrain.personaBuilder.testPersona", "Test Persona")}
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!canSave}
                    className="flex h-11 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50 max-sm:flex-1 max-sm:justify-center max-sm:whitespace-nowrap max-sm:px-3"
                  >
                    {isNew ? t("secondBrain.personaBuilder.savePersona", "Save Persona") : t("secondBrain.personaBuilder.saveChanges", "Save Changes")}
                  </button>
                </div>
              </header>

              <div>
                <label className="mb-1.5 block text-[13.5px] font-semibold text-ink">
                  {t("secondBrain.personaBuilder.personaName", "Persona Name")}
                  <span className="ml-1 text-status-danger-text">*</span>
                </label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t("secondBrain.personaBuilder.namePlaceholder", "e.g. Warm Admissions Counselor")}
                  autoComplete="off"
                  className={cn(fieldCls, "h-12 py-0")}
                />
              </div>

              <ToneEditor
                label={t("secondBrain.personaBuilder.toneDescriptors", "Tone Descriptors")}
                addLabel={t("secondBrain.personaBuilder.addTone", "Add tone")}
                items={draft.toneDescriptors}
                onChange={(toneDescriptors) => setDraft({ ...draft, toneDescriptors })}
              />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <ListEditor
                  label={t("secondBrain.personaBuilder.dos", "Do's")}
                  addLabel={t("secondBrain.personaBuilder.addDo", "Add a do")}
                  placeholder={t("secondBrain.personaBuilder.dosPlaceholder", "e.g. Use the caller's name")}
                  items={draft.voiceGuidelines.dos}
                  onChange={(dos) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, dos } })}
                />
                <ListEditor
                  label={t("secondBrain.personaBuilder.donts", "Don'ts")}
                  addLabel={t("secondBrain.personaBuilder.addDont", "Add a don't")}
                  placeholder={t("secondBrain.personaBuilder.dontsPlaceholder", "e.g. Don't use jargon")}
                  items={draft.voiceGuidelines.donts}
                  onChange={(donts) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, donts } })}
                />
              </div>

              <ListEditor
                label={t("secondBrain.personaBuilder.samplePhrases", "Sample Phrases")}
                addLabel={t("secondBrain.personaBuilder.addPhrase", "Add a sample phrase")}
                placeholder={t("secondBrain.personaBuilder.samplePhrasesPlaceholder", "e.g. Totally understand, let's figure this out.")}
                items={draft.voiceGuidelines.samplePhrases}
                onChange={(samplePhrases) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, samplePhrases } })}
              />

              {/* AI disclosure — compliance field */}
              <div className="rounded-[18px] border border-accent-violet-500/20 bg-accent-violet-500/[0.06] p-4">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-[14.5px] font-bold text-ink">{t("secondBrain.personaBuilder.aiDisclosureText", "AI Disclosure Text")}</h3>
                  <span className="rounded-full bg-gradient-accent px-2.5 py-0.5 text-[11px] font-semibold text-white">{t("secondBrain.personaBuilder.required", "Required")}</span>
                </div>
                <p className="mt-1 text-[12.5px] text-ink-muted">
                  {t("secondBrain.personaBuilder.aiDisclosureHint", "The exact sentence the agent uses to identify itself as an AI — the DPDP-relevant compliance field, not a tone note.")}
                </p>
                <div className="relative mt-3">
                  <textarea
                    value={draft.voiceGuidelines.aiDisclosureText}
                    maxLength={DISCLOSURE_MAX}
                    onChange={(e) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, aiDisclosureText: e.target.value } })}
                    rows={3}
                    placeholder={t("secondBrain.personaBuilder.aiDisclosurePlaceholder", "Hi, this is an AI assistant calling on behalf of {{client_name}}…")}
                    className={cn(fieldCls, "scrollbar-thin resize-y pb-6 leading-relaxed")}
                  />
                  <span className="pointer-events-none absolute bottom-2 right-3.5 text-[12px] text-ink-muted">
                    {draft.voiceGuidelines.aiDisclosureText.length}/{DISCLOSURE_MAX}
                  </span>
                </div>
              </div>

              {/* test */}
              <div className="rounded-[18px] border border-accent-violet-500/15 bg-white/45 p-4">
                <div className="flex items-center gap-3">
                  <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px]">
                    <FlaskConical size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-ink">{t("secondBrain.personaBuilder.testThis", "Test This Persona")}</p>
                    <p className="text-[12.5px] text-ink-muted">{t("secondBrain.personaBuilder.testHint", "Send a sample turn through just this persona — not a full agent conversation.")}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-stretch gap-3 max-sm:flex-col">
                  <textarea
                    id="persona-test-input"
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    rows={2}
                    placeholder={t("secondBrain.personaBuilder.testPlaceholder", "e.g. How much does the MBA program cost?")}
                    className={cn(fieldCls, "scrollbar-thin min-w-0 flex-1 resize-none")}
                  />
                  <button
                    type="button"
                    onClick={runTest}
                    disabled={!testInput.trim() || testing}
                    className="flex shrink-0 items-center gap-2.5 self-center rounded-[14px] border border-white/35 bg-gradient-accent px-5 py-3 text-[13.5px] max-sm:min-h-11 max-sm:justify-center max-sm:self-stretch font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
                  >
                    {testing ? <Spinner size={15} className="!border-white/30 !border-t-white" /> : <Play size={16} />}
                    {testing ? t("secondBrain.personaBuilder.running", "Running…") : t("secondBrain.personaBuilder.runTest", "Run Test Turn")}
                  </button>
                </div>
                {testOutput && (
                  <div className="mt-3 whitespace-pre-wrap rounded-xl border border-white bg-white/70 p-3 text-[13px] leading-relaxed text-ink">{testOutput}</div>
                )}
              </div>

              {/* linked voice (read-only) */}
              <div className="flex items-center gap-3.5 rounded-2xl border border-white bg-white/55 p-3.5">
                <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
                  <Mic size={18} />
                </span>
                <div className="min-w-0 text-[13px]">
                  <p className="font-semibold text-ink">{t("secondBrain.personaBuilder.linkedVoice", "Linked Voice (read-only)")}</p>
                  {draft.linkedTtsVoiceLabel ? (
                    <Link href="/agent-studio/agents" className="text-accent-violet-600 hover:underline">
                      {draft.linkedTtsVoiceLabel}
                    </Link>
                  ) : (
                    <p className="text-ink-muted">
                      {t("secondBrain.personaBuilder.noLinkedVoice", "Not yet paired with a TTS voice — configure in Agent Studio's Audio tab.")}
                    </p>
                  )}
                </div>
              </div>
            </div>
            </ReadOnlyScope>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <span className="glass-tile flex h-16 w-16 items-center justify-center rounded-[20px]">
                <Users size={28} />
              </span>
              <p className="text-[15px] font-semibold text-ink">{t("secondBrain.personaBuilder.noneSelected", "No persona selected")}</p>
              <EditOnly sub="second_brain.persona_builder">
              <button
                type="button"
                onClick={startNew}
                className="mt-1 flex h-11 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36)] transition-all hover:-translate-y-px hover:brightness-105"
              >
                <Plus size={16} /> {t("secondBrain.personaBuilder.newPersona", "New Persona")}
              </button>
              </EditOnly>
            </div>
          )}
        </section>
      </div>

      <Drawer open={!!usedByTarget} onClose={() => setUsedByTarget(null)} title={t("secondBrain.personaBuilder.usedByTitle", "Used By")} subtitle={usedByTarget?.name} width="w-[420px]">
        {usedByTarget && (
          <div className="flex flex-col gap-2 px-4 py-5 sm:px-6">
            {usedByAgentNames(usedByTarget.usedByAgentIds).length === 0 ? (
              <p className="text-sm text-ink-muted">{t("secondBrain.personaBuilder.noAgentsAttached", "Not yet attached to any agent.")}</p>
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
    </>
  );
}
