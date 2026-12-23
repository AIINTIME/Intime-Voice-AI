"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Check, Palette, UserRound } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { FormSelect } from "@/components/ui/form-select";
import { cn } from "@/lib/utils";
import { FormField } from "@/features/settings/components/form-field";
import { AgentOrb } from "@/features/virtual-agents/components/agent-orb";
import { listAgents } from "@/features/agent-studio/api/agents";
import { agents as sampleStudioAgents } from "@mock/agent-studio/agent-studio";
import { themeOptions } from "@mock/virtual-agents/create-form";
import type { OrbTone, VirtualAgent } from "@mock/virtual-agents/virtual-agents";

/** Flat, traditional field: white, one thin border, a green border and ring on focus. No inset or raised shadow. */
const FIELD_CLS =
  "min-h-11 w-full rounded-lg border border-[#c9d6ce] bg-white px-3.5 py-2.5 text-sm text-ink shadow-none outline-none transition-colors placeholder:text-[#8d9c94] hover:border-[#9db4a6] focus:border-[#12a46f] focus:ring-2 focus:ring-[#12a46f]/20";
const SELECT_CLS = `${FIELD_CLS} focus-visible:border-[#12a46f] focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-[#12a46f]/20`;

/** A field that shows a value taken from the chosen agent. It cannot be edited here. */
function ReadOnlyField({ value, placeholder }: { value: string | null; placeholder: string }) {
  return (
    <div className="flex min-h-11 w-full items-center rounded-lg border border-[#dbe5df] bg-[#f4f8f5] px-3.5 py-2.5 text-sm">
      {value ? <span className="truncate font-medium text-ink">{value}</span> : <span className="truncate text-[#8d9c94]">{placeholder}</span>}
    </div>
  );
}

/** What the form needs from an Agent Studio agent. */
interface StudioAgent {
  id: string;
  name: string;
  /** The agent's category: Agent Studio keeps it in the agent's industry field. */
  category: string | null;
}

/** Same card as the Add user form's sections: plain, or with the mint banner header. */
function PanelCard({
  icon,
  title,
  hint,
  banner,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  banner?: boolean;
  children: React.ReactNode;
}) {
  if (banner) {
    return (
      <section className="overflow-hidden rounded-2xl border border-[#cfe6d8] bg-white shadow-[0_1px_2px_rgba(16,94,60,0.06)]">
        <div className="flex items-center gap-4 bg-gradient-to-r from-[#dff6ea] via-[#e6f8f0] to-[#d6eff5] px-4 py-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e1f6ea] text-[#067a4f] ring-1 ring-[#bfe3cf]">
            {icon}
          </span>
          <span className="h-10 w-px shrink-0 bg-[#12a46f]/50" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h4 className="font-display text-lg font-bold leading-tight text-[#0b4d33]">{title}</h4>
            {hint && <p className="mt-0.5 text-xs leading-snug text-[#4a6b5a]">{hint}</p>}
          </div>
        </div>
        <div className="p-4">{children}</div>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-[#cfe6d8] bg-white p-4 shadow-[0_1px_2px_rgba(16,94,60,0.06)]">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e1f6ea] text-[#067a4f]">{icon}</span>
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-ink">{title}</h4>
          {hint && <p className="text-xs text-ink-muted">{hint}</p>}
        </div>
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/** Create or edit a virtual agent. Design only: it holds what you pick, but nothing is saved. Pass `agent` to edit one. */
export function CreateAgentDrawer({
  open,
  onClose,
  agent,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  agent?: VirtualAgent | null;
  /** Called with the chosen values when the user saves. */
  onSave?: (values: { name: string; category: string | null; tone: OrbTone }) => void;
}) {
  const editing = !!agent;
  const [studioAgents, setStudioAgents] = useState<StudioAgent[] | null>(null); // null while the list loads
  const [sample, setSample] = useState(false); // true when the list could not be loaded and sample agents are shown
  // What the user picked in this session. While null, the form shows the edited agent's own values (or the defaults).
  const [pickedAgentId, setAgentId] = useState<string | null>(null);
  const [pickedTone, setTone] = useState<OrbTone | null>(null);
  const requested = useRef(false);

  // The agents already created in Agent Studio (the same read-only list Agent Studio uses). Loaded once, the first time the form opens.
  useEffect(() => {
    if (!open || requested.current) return;
    requested.current = true;
    listAgents({ pageSize: 100 })
      .then((res) => setStudioAgents(res.agents.map((a) => ({ id: a.id, name: a.name, category: a.industry }))))
      .catch(() => {
        setSample(true);
        setStudioAgents(sampleStudioAgents.map((a) => ({ id: a.id, name: a.name, category: a.industry ?? null })));
      });
  }, [open]);

  // When editing, the agent being edited comes first and stands in for any Agent Studio agent with the same name.
  const agentList: StudioAgent[] | null = agent
    ? [{ id: agent.id, name: agent.name, category: agent.category }, ...(studioAgents ?? []).filter((a) => a.name !== agent.name)]
    : studioAgents;

  const agentId = pickedAgentId ?? agent?.id ?? "";
  const tone = pickedTone ?? agent?.theme.tone ?? themeOptions[0].tone;
  const chosen = agentList?.find((a) => a.id === agentId) ?? null;

  const reset = () => {
    setAgentId(null);
    setTone(null);
  };
  const close = () => {
    onClose();
    reset();
  };

  return (
    <Drawer
      open={open}
      onClose={close}
      variant="form"
      icon={<Bot size={20} />}
      title={editing ? "Edit virtual agent" : "Create a virtual agent"}
      subtitle={editing ? "Change the agent or its theme." : "Pick an agent from Agent Studio, then choose its theme. It gets a shareable talk link."}
      width="w-[620px]"
      footer={
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={close}
            className="rounded-xl border border-[#8fcfae] bg-white px-4 py-2.5 text-sm font-semibold text-[#0b6b45] transition-colors hover:bg-[#f1faf5] max-sm:min-h-10"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!chosen}
            onClick={() => {
              if (chosen) onSave?.({ name: chosen.name, category: chosen.category, tone });
              close();
            }}
            className="rounded-xl bg-gradient-to-br from-[#0f9d68] to-[#12b57a] px-6 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(10,140,95,0.35)] transition-all duration-200 hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:brightness-100 max-sm:min-h-10"
          >
            {editing ? "Save changes" : "Create agent"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <PanelCard icon={<UserRound size={17} />} title="Agent" hint="Choose an agent you already created in Agent Studio.">
          <div className="flex flex-col gap-4">
            <FormField label="Agent" hint={sample ? "Agent Studio could not be reached, so sample agents are shown." : undefined}>
              <FormSelect
                value={agentId}
                onChange={setAgentId}
                options={(agentList ?? []).map((a) => ({ value: a.id, label: a.name }))}
                ariaLabel="Agent"
                placeholder={agentList === null ? "Loading agents..." : agentList.length ? "Select an agent" : "No agents created yet"}
                className={SELECT_CLS}
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Agent name">
                <ReadOnlyField value={chosen?.name ?? null} placeholder="Comes from the agent" />
              </FormField>
              <FormField label="Agent category">
                <ReadOnlyField value={chosen ? (chosen.category?.trim() || "Other") : null} placeholder="Comes from the agent" />
              </FormField>
            </div>
          </div>
        </PanelCard>

        <PanelCard banner icon={<Palette size={22} />} title="Appearance" hint="The orb people see on the talk page.">
          <div className="flex flex-col gap-5">
            <FormField label="Agent theme">
              <div role="radiogroup" aria-label="Agent theme" className="flex flex-wrap gap-3">
                {themeOptions.map((o) => {
                  const on = tone === o.tone;
                  return (
                    <button
                      key={o.tone}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={o.name}
                      title={o.name}
                      onClick={() => setTone(o.tone)}
                      className={cn(
                        "relative rounded-full p-1 transition-all duration-200",
                        on ? "ring-2 ring-[#12a46f] ring-offset-2" : "ring-1 ring-transparent hover:ring-[#8fcfae] hover:ring-offset-2",
                      )}
                    >
                      <AgentOrb tone={o.tone} className="h-11 w-11" />
                      {on && (
                        <span className="absolute -right-0.5 -top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#12a46f] text-white shadow">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </FormField>
          </div>
        </PanelCard>
      </div>
    </Drawer>
  );
}
