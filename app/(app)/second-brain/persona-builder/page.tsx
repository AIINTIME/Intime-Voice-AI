"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Plus, X } from "lucide-react";
import { Bot } from "lucide-react";
import Link from "next/link";
import {
  SecondBrainPageHeader,
  ToolbarRow,
  ContentRegion,
  FuchsiaButton,
  UsedByChip,
} from "@/components/second-brain/second-brain-shell";
import { ToolbarSearch } from "@/components/calls/form-controls";
import { Drawer } from "@/components/ui/drawer";
import { agents } from "@/lib/agent-studio-data";
import { personas as initialPersonas, fmtRelative, type Persona } from "@/lib/second-brain-data";

function ListInput({
  label,
  items,
  onChange,
  placeholder,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState("");

  const add = () => {
    if (!draft.trim()) return;
    onChange([...items, draft.trim()]);
    setDraft("");
  };

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{label}</label>
      <div className="flex flex-col gap-1.5">
        {items.map((item, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-2 rounded-lg bg-ink/5 px-3 py-1.5 text-sm text-ink dark:bg-white/5 dark:text-ink-dark"
          >
            <span className="truncate">{item}</span>
            <button
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="shrink-0 rounded p-0.5 text-ink-muted hover:bg-ink/10 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10"
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          placeholder={placeholder}
          className="flex-1 rounded-xl bg-base px-3 py-1.5 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
        />
        <button
          onClick={add}
          className="rounded-xl bg-base px-3 py-1.5 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
        >
          Add
        </button>
      </div>
    </div>
  );
}

function ChipInput({ items, onChange }: { items: string[]; onChange: (items: string[]) => void }) {
  const [draft, setDraft] = useState("");

  const add = () => {
    if (!draft.trim()) return;
    onChange([...items, draft.trim()]);
    setDraft("");
  };

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">Tone Descriptors</label>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item, i) => (
          <span
            key={i}
            className="flex items-center gap-1 rounded-full bg-accent-fuchsia-50 px-2.5 py-1 text-xs font-medium text-accent-fuchsia-700 dark:bg-accent-fuchsia-500/15 dark:text-accent-fuchsia-300"
          >
            {item}
            <button onClick={() => onChange(items.filter((_, idx) => idx !== i))} className="hover:text-accent-fuchsia-900 dark:hover:text-white">
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          onBlur={add}
          placeholder="Add descriptor…"
          className="min-w-[100px] flex-1 rounded-full bg-base px-2.5 py-1 text-xs text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
        />
      </div>
    </div>
  );
}

export default function PersonaBuilderPage() {
  const [personas, setPersonas] = useState<Persona[]>(initialPersonas);
  const [search, setSearch] = useState("");
  const [usedByTarget, setUsedByTarget] = useState<Persona | null>(null);

  const [editing, setEditing] = useState<Persona | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [draft, setDraft] = useState<Persona | null>(null);

  const filtered = useMemo(
    () => personas.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())),
    [personas, search]
  );

  const blankPersona = (): Persona => ({
    id: `per_${Date.now()}`,
    name: "",
    toneDescriptors: [],
    voiceGuidelines: { dos: [], donts: [], samplePhrases: [], aiDisclosureText: "" },
    linkedTtsVoiceLabel: null,
    usedByAgentIds: [],
    updatedAt: new Date().toISOString(),
  });

  const openEditor = (p: Persona | null) => {
    if (p) {
      setEditing(p);
      setIsNew(false);
      setDraft({ ...p, voiceGuidelines: { ...p.voiceGuidelines } });
    } else {
      setEditing(null);
      setIsNew(true);
      setDraft(blankPersona());
    }
  };

  const closeEditor = () => {
    setEditing(null);
    setIsNew(false);
    setDraft(null);
  };

  const handleSave = () => {
    if (!draft || !draft.name.trim() || !draft.voiceGuidelines.aiDisclosureText.trim()) return;
    const saved = { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() };
    if (editing) {
      setPersonas((prev) => prev.map((p) => (p.id === editing.id ? saved : p)));
    } else {
      setPersonas((prev) => [saved, ...prev]);
    }
    closeEditor();
  };

  const usedByAgentNames = (ids: string[]) => ids.map((id) => agents.find((a) => a.id === id)?.name ?? id);

  // --- Detail / editor view ---
  if ((editing || isNew) && draft) {
    const canSave = draft.name.trim().length > 0 && draft.voiceGuidelines.aiDisclosureText.trim().length > 0;
    return (
      <>
        <SecondBrainPageHeader title={isNew ? "New Persona" : editing!.name} subtitle="Second Brain · Persona Builder" />
        <ToolbarRow>
          <button
            onClick={closeEditor}
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <ArrowLeft size={15} /> Back to Persona Builder
          </button>
          <div className="ml-auto">
            <FuchsiaButton onClick={handleSave} disabled={!canSave}>
              Save Persona
            </FuchsiaButton>
          </div>
        </ToolbarRow>

        <ContentRegion className="px-6 py-5">
          <div className="mx-auto flex max-w-2xl flex-col gap-5">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">Name</label>
              <input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. Warm Admissions Counselor"
                className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
            </div>

            <ChipInput
              items={draft.toneDescriptors}
              onChange={(toneDescriptors) => setDraft({ ...draft, toneDescriptors })}
            />

            <div className="grid grid-cols-2 gap-4">
              <ListInput
                label="Do's"
                items={draft.voiceGuidelines.dos}
                onChange={(dos) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, dos } })}
                placeholder="e.g. Use the caller's name"
              />
              <ListInput
                label="Don'ts"
                items={draft.voiceGuidelines.donts}
                onChange={(donts) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, donts } })}
                placeholder="e.g. Don't use jargon"
              />
            </div>

            <ListInput
              label="Sample Phrases"
              items={draft.voiceGuidelines.samplePhrases}
              onChange={(samplePhrases) => setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, samplePhrases } })}
              placeholder="e.g. Totally understand, let's figure this out."
            />

            <div className="rounded-2xl border border-accent-fuchsia-200 bg-accent-fuchsia-50/50 p-4 dark:border-accent-fuchsia-500/30 dark:bg-accent-fuchsia-500/5">
              <label className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-accent-fuchsia-700 dark:text-accent-fuchsia-300">
                AI Disclosure Text
                <span className="rounded-full bg-accent-fuchsia-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">Required</span>
              </label>
              <p className="mb-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                The exact sentence the agent uses to identify itself as an AI — the DPDP-relevant compliance field, not a tone note.
              </p>
              <textarea
                value={draft.voiceGuidelines.aiDisclosureText}
                onChange={(e) =>
                  setDraft({ ...draft, voiceGuidelines: { ...draft.voiceGuidelines, aiDisclosureText: e.target.value } })
                }
                rows={2}
                placeholder="Hi, this is an AI assistant calling on behalf of {{client_name}}…"
                className="w-full resize-none rounded-xl bg-white px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-muted dark:text-ink-dark-muted">Linked Voice (read-only)</p>
              {draft.linkedTtsVoiceLabel ? (
                <Link
                  href="/agent-studio/agents"
                  className="inline-flex items-center gap-2 rounded-full bg-ink/5 px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-accent-fuchsia-50 hover:text-accent-fuchsia-700 dark:bg-white/5 dark:text-ink-dark-muted dark:hover:bg-accent-fuchsia-500/15 dark:hover:text-accent-fuchsia-300"
                >
                  <Bot size={13} /> {draft.linkedTtsVoiceLabel}
                </Link>
              ) : (
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">Not yet paired with a TTS voice — configure in Agent Studio's Audio tab.</p>
              )}
            </div>

            {editing && editing.usedByAgentIds.length > 0 && (
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                Used by: {usedByAgentNames(editing.usedByAgentIds).join(", ")}
              </p>
            )}
          </div>
        </ContentRegion>
      </>
    );
  }

  // --- List view ---
  return (
    <>
      <SecondBrainPageHeader title="Persona Builder" subtitle="Second Brain" />

      <ToolbarRow>
        <ToolbarSearch value={search} onChange={setSearch} placeholder="Search personas…" />
        <div className="ml-auto">
          <FuchsiaButton onClick={() => openEditor(null)}>
            <Plus size={14} /> New Persona
          </FuchsiaButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[26%]" />
            <col className="w-[32%]" />
            <col className="w-[16%]" />
            <col className="w-[16%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">Name</th>
              <th className="px-3 py-3 font-medium">Tone</th>
              <th className="px-3 py-3 font-medium">Used By</th>
              <th className="px-3 py-3 font-medium">Last Edited</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr
                key={p.id}
                onClick={() => openEditor(p)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-fuchsia-50/40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={p.name}>
                  {p.name}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {p.toneDescriptors.slice(0, 3).map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-accent-fuchsia-50 px-2 py-0.5 text-[11px] font-medium text-accent-fuchsia-700 dark:bg-accent-fuchsia-500/15 dark:text-accent-fuchsia-300"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <UsedByChip count={p.usedByAgentIds.length} onClick={() => setUsedByTarget(p)} />
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtRelative(p.updatedAt)}</td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditor(p);
                    }}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-accent-fuchsia-700 transition-colors hover:bg-accent-fuchsia-50 dark:text-accent-fuchsia-300 dark:hover:bg-accent-fuchsia-500/10"
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  No personas match this search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>

      <Drawer open={!!usedByTarget} onClose={() => setUsedByTarget(null)} title="Used By" subtitle={usedByTarget?.name} width="w-[420px]">
        {usedByTarget && (
          <div className="flex flex-col gap-2 px-6 py-5">
            {usedByAgentNames(usedByTarget.usedByAgentIds).length === 0 ? (
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">Not yet attached to any agent.</p>
            ) : (
              usedByAgentNames(usedByTarget.usedByAgentIds).map((name) => (
                <div key={name} className="rounded-xl border border-ink/10 px-3 py-2.5 text-sm text-ink dark:border-white/10 dark:text-ink-dark">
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
