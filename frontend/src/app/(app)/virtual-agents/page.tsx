"use client";

import { useState } from "react";
import { Check, ExternalLink, Link2, Pencil, Plus } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { useT } from "@/lib/i18n/language-provider";
import { themeOptions } from "@mock/virtual-agents/create-form";
import { AgentOrb } from "@/features/virtual-agents/components/agent-orb";
import { CategoryFilter, FILTER_ALL, FILTER_OTHER } from "@/features/virtual-agents/components/category-filter";
import { categoryView } from "@/features/virtual-agents/lib/category-view";
import { findCategory } from "@mock/agent-studio/categories";
import { CreateAgentDrawer } from "@/features/virtual-agents/components/create-agent-drawer";
import { virtualAgents as initialAgents, type VirtualAgent } from "@mock/virtual-agents/virtual-agents";

// Set as an inline style so the five columns always apply (a utility class for this grid did not render).
const COLUMNS = "grid items-center gap-x-4";
const COLUMNS_STYLE = { gridTemplateColumns: "88px minmax(0,1.5fr) minmax(0,1.5fr) minmax(0,1fr) 400px" } as const;

/** Outline buttons. On hover a coloured fill slides in from the left, the label turns white, the button lifts and its icon moves. */
const ACTION_BASE =
  "group relative inline-flex h-10 items-center gap-2 overflow-hidden whitespace-nowrap rounded-xl border-[1.5px] bg-white/70 px-4 text-sm font-semibold transition-all duration-300 ease-out hover:-translate-y-0.5 hover:text-white active:translate-y-0 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0";
/** Edit agent: green. */
const EDIT_BTN = `${ACTION_BASE} border-[#12a46f] text-[#0f7a52] hover:shadow-[0_8px_18px_rgba(15,157,104,0.28)] focus-visible:ring-[#12a46f]/40`;
const EDIT_FILL = "from-[#0f9d68] to-[#12b57a]";
/** Copy Link: blue. */
const COPY_BTN = `${ACTION_BASE} border-[#2f6fed] text-[#1f57c9] hover:shadow-[0_8px_18px_rgba(47,111,237,0.28)] focus-visible:ring-[#2f6fed]/40`;
const COPY_FILL = "from-[#2563eb] to-[#4f8bff]";
/** Open agent: a light violet glass icon button. No hover effect. */
const OPEN_BTN =
  "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/80 bg-gradient-to-br from-[#ede7ff]/90 via-white/60 to-[#f6f2ff]/80 text-[#7c4ddb] shadow-[0_4px_14px_rgba(124,77,219,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b5cf6]/40 focus-visible:ring-offset-2";
const ACTION_FILL =
  "pointer-events-none absolute inset-0 origin-left scale-x-0 bg-gradient-to-r transition-transform duration-300 ease-out group-hover:scale-x-100 motion-reduce:transition-none";
const ACTION_ICON = "relative transition-transform duration-300 ease-out motion-reduce:transition-none";

/** Virtual Agents: a design-only page. The rows are mock data (see Mockup Data/app/virtual-agents). */
export default function VirtualAgentsPage() {
  const t = useT();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [rows, setRows] = useState<VirtualAgent[]>(initialAgents); // the list on screen; Save in the edit form updates it
  const [filter, setFilter] = useState(FILTER_ALL);
  const [editing, setEditing] = useState<VirtualAgent | null>(null);

  /** Copies the agent's talk page link. */
  function copyLink(agent: VirtualAgent) {
    const url = `${window.location.origin}/talk/${agent.id}`;
    const done = () => {
      setCopiedId(agent.id);
      window.setTimeout(() => setCopiedId((id) => (id === agent.id ? null : id)), 2000);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done, done);
    } else {
      done();
    }
  }
  // Which filter group an agent belongs to: its Agent Studio category, or Other (no category, or one the user typed).
  const groupOf = (a: VirtualAgent) => findCategory(a.category)?.label ?? FILTER_OTHER;
  const counts: Record<string, number> = { [FILTER_ALL]: rows.length };
  for (const a of rows) counts[groupOf(a)] = (counts[groupOf(a)] ?? 0) + 1;
  const shown = filter === FILTER_ALL ? rows : rows.filter((a) => groupOf(a) === filter);

  return (
    <>
      <TopBar
        title={t("sidebar.nav.virtualAgents", "Virtual Agents")}
        subtitle={t("virtualAgents.subtitle", "Virtual agents for your organization.")}
        actions={
          <>
            <CategoryFilter value={filter} onChange={setFilter} counts={counts} />
            <button type="button" onClick={() => setCreateOpen(true)} className={headerPrimaryButtonCls}>
              <Plus size={16} /> {t("virtualAgents.create", "Create Virtual Agent")}
            </button>
          </>
        }
      />

      <CreateAgentDrawer
        open={createOpen || !!editing}
        agent={editing}
        onSave={(v) => {
          if (!editing) return;
          const theme = themeOptions.find((o) => o.tone === v.tone) ?? editing.theme;
          setRows((list) =>
            list.map((r) => (r.id === editing.id ? { ...r, name: v.name, category: v.category, theme: { tone: theme.tone, name: theme.name, hex: theme.hex } } : r)),
          );
        }}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
      />

      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto bg-white/45">
        <div className="min-w-[1060px]">
          <div style={COLUMNS_STYLE} className={`${COLUMNS} sticky top-0 z-10 bg-[#e3f5ec] px-2 py-4 text-[15px] font-bold text-ink`}>
            <span className="px-4 text-center">{t("virtualAgents.col.srNo", "Sr. No.")}</span>
            <span>{t("virtualAgents.col.category", "Agent Category")}</span>
            <span>{t("virtualAgents.col.name", "Agent Name")}</span>
            <span className="text-center">{t("virtualAgents.col.theme", "Agent Theme")}</span>
            <span className="text-center">{t("virtualAgents.col.action", "Action")}</span>
          </div>

          <ul>
            {shown.map((agent, i) => {
              const { Icon, label, tile } = categoryView(agent.category);
              return (
                <li key={agent.id} style={COLUMNS_STYLE} className={`${COLUMNS} border-t border-ink/5 bg-white/60 px-2 py-3 transition-colors hover:bg-white/90`}>
                  <span className="mx-auto flex h-11 w-16 items-center justify-center rounded-xl bg-[#e3f5ec] text-[16px] font-normal text-ink">
                    {String(i + 1).padStart(2, "0")}
                  </span>

                  <div className="flex min-w-0 items-center gap-4">
                    <span className={`flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl ${tile}`}>
                      <Icon size={30} strokeWidth={1.9} />
                    </span>
                    <p className="min-w-0 truncate text-[16px] font-normal leading-tight text-ink">{label}</p>
                  </div>

                  <p className="min-w-0 truncate text-[16px] font-normal text-ink">{agent.name}</p>

                  <div className="flex min-w-0 items-center justify-center">
                    <AgentOrb tone={agent.theme.tone} className="h-12 w-12 shrink-0" />
                  </div>

                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(agent)}
                      aria-label={`${t("virtualAgents.edit", "Edit agent")} ${agent.name}`}
                      className={EDIT_BTN}
                    >
                      <span className={`${ACTION_FILL} ${EDIT_FILL}`} aria-hidden="true" />
                      <Pencil size={16} className={`${ACTION_ICON} group-hover:-rotate-12 group-hover:scale-110`} />
                      <span className="relative">{t("virtualAgents.edit", "Edit agent")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(agent)}
                      aria-label={`${t("virtualAgents.copyLink", "Copy Link")} ${agent.name}`}
                      className={COPY_BTN}
                    >
                      <span className={`${ACTION_FILL} ${COPY_FILL}`} aria-hidden="true" />
                      {copiedId === agent.id ? (
                        <Check size={16} strokeWidth={2.6} className={`${ACTION_ICON} group-hover:scale-110`} />
                      ) : (
                        <Link2 size={16} className={`${ACTION_ICON} group-hover:-rotate-45 group-hover:scale-110`} />
                      )}
                      <span className="relative">
                        {copiedId === agent.id ? t("virtualAgents.linkCopied", "Link copied") : t("virtualAgents.copyLink", "Copy Link")}
                      </span>
                    </button>
                    <a
                      href={`/talk/${agent.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("virtualAgents.open", "Open agent")} ${agent.name}`}
                      title={t("virtualAgents.open", "Open agent")}
                      className={OPEN_BTN}
                    >
                      <ExternalLink size={18} />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && (
            <p className="px-4 py-14 text-center text-sm text-ink-muted">{t("virtualAgents.emptyFilter", "No virtual agents in this category.")}</p>
          )}
        </div>
      </div>
    </>
  );
}
