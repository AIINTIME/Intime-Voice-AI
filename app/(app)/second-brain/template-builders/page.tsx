"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Sparkles } from "lucide-react";
import {
  SecondBrainPageHeader,
  ToolbarRow,
  ContentRegion,
  FuchsiaButton,
  UsedByChip,
} from "@/components/second-brain/second-brain-shell";
import { ToolbarSelect } from "@/components/calls/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { FlowTab } from "@/components/agent-studio/agent-builder/tabs/flow-tab";
import { agents } from "@/lib/agent-studio-data";
import { clients, type Client } from "@/lib/calls-data";
import {
  flowTemplates as initialTemplates,
  flowTemplateCategories,
  fmtRelative,
  type FlowTemplate,
  type FlowTemplateCategory,
} from "@/lib/second-brain-data";

const categoryLabel: Record<FlowTemplateCategory, string> = {
  "inbound-admissions": "Inbound Admissions",
  "outbound-admissions": "Outbound Admissions",
  "fee-reminder": "Fee Reminder",
  "support-concierge": "Support Concierge",
};

export default function TemplateBuildersPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<FlowTemplate[]>(initialTemplates);
  const [categoryFilter, setCategoryFilter] = useState<FlowTemplateCategory | "all">("all");
  const [usedByTarget, setUsedByTarget] = useState<FlowTemplate | null>(null);
  const [detail, setDetail] = useState<FlowTemplate | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createdInfo, setCreatedInfo] = useState<{ agentName: string } | null>(null);

  // create-agent form state
  const [formName, setFormName] = useState("");
  const [formClient, setFormClient] = useState<Client>(clients[0]);
  const [formType, setFormType] = useState<"inbound" | "outbound">("inbound");

  const filtered = useMemo(
    () => (categoryFilter === "all" ? templates : templates.filter((t) => t.category === categoryFilter)),
    [templates, categoryFilter]
  );

  const usedByAgentNames = (ids: string[]) => ids.map((id) => agents.find((a) => a.id === id)?.name ?? id);

  const openCreate = (t: FlowTemplate) => {
    setFormName(`${t.name} — New Agent`);
    setFormClient(clients[0]);
    setFormType(t.category.startsWith("outbound") ? "outbound" : "inbound");
    setCreatedInfo(null);
    setCreateOpen(true);
  };

  const closeCreate = () => {
    setCreateOpen(false);
    setCreatedInfo(null);
  };

  const handleCreateAgent = () => {
    if (!detail || !formName.trim()) return;
    setTemplates((prev) =>
      prev.map((t) => (t.id === detail.id ? { ...t, usedByAgentIds: [...t.usedByAgentIds, `agent_new_${Date.now()}`] } : t))
    );
    setCreatedInfo({ agentName: formName.trim() });
  };

  const goToAgentStudio = () => {
    closeCreate();
    router.push("/agent-studio/agents");
  };

  // --- Detail view ---
  if (detail) {
    return (
      <>
        <SecondBrainPageHeader title={detail.name} subtitle="Second Brain · Template Builders" />
        <ToolbarRow>
          <button
            onClick={() => setDetail(null)}
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <ArrowLeft size={15} /> Back to Template Builders
          </button>
          <StatusPill status="neutral">{categoryLabel[detail.category]}</StatusPill>
          <div className="ml-auto">
            <FuchsiaButton onClick={() => openCreate(detail)} className="text-[15px] px-5 py-2.5 shadow-lg">
              <Sparkles size={15} /> Create Agent from Template
            </FuchsiaButton>
          </div>
        </ToolbarRow>

        {/* Named 100vh exception: the flow canvas owns its own overflow-hidden region, not the outer scroll. */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <FlowTab nodes={detail.nodes} edges={detail.edges} mode="template" />
        </div>

        <CreateAgentModal
          open={createOpen}
          onClose={closeCreate}
          template={detail}
          name={formName}
          setName={setFormName}
          client={formClient}
          setClient={setFormClient}
          type={formType}
          setType={setFormType}
          createdInfo={createdInfo}
          onSubmit={handleCreateAgent}
          onOpenInAgentStudio={goToAgentStudio}
        />
      </>
    );
  }

  // --- List view ---
  return (
    <>
      <SecondBrainPageHeader title="Template Builders" subtitle="Second Brain" />

      <ToolbarRow>
        <ToolbarSelect
          value={categoryFilter}
          onChange={(v) => setCategoryFilter(v as FlowTemplateCategory | "all")}
          options={[{ label: "All categories", value: "all" }, ...flowTemplateCategories.map((c) => ({ label: c.label, value: c.value }))]}
        />
        <div className="ml-auto">
          <FuchsiaButton onClick={() => {}}>
            <Plus size={14} /> New Template
          </FuchsiaButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[32%]" />
            <col className="w-[22%]" />
            <col className="w-[18%]" />
            <col className="w-[18%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">Name</th>
              <th className="px-3 py-3 font-medium">Category</th>
              <th className="px-3 py-3 font-medium">Used By</th>
              <th className="px-3 py-3 font-medium">Last Edited</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((t) => (
              <tr
                key={t.id}
                onClick={() => setDetail(t)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-fuchsia-50/40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={t.name}>
                  {t.name}
                </td>
                <td className="px-3 py-2.5">
                  <StatusPill status="neutral">{categoryLabel[t.category]}</StatusPill>
                </td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <UsedByChip count={t.usedByAgentIds.length} onClick={() => setUsedByTarget(t)} />
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtRelative(t.updatedAt)}</td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDetail(t);
                      openCreate(t);
                    }}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-accent-fuchsia-700 transition-colors hover:bg-accent-fuchsia-50 dark:text-accent-fuchsia-300 dark:hover:bg-accent-fuchsia-500/10"
                  >
                    Create Agent
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  No templates match this filter.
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
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">Not yet used to seed any agent.</p>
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

function CreateAgentModal({
  open,
  onClose,
  template,
  name,
  setName,
  client,
  setClient,
  type,
  setType,
  createdInfo,
  onSubmit,
  onOpenInAgentStudio,
}: {
  open: boolean;
  onClose: () => void;
  template: FlowTemplate;
  name: string;
  setName: (v: string) => void;
  client: Client;
  setClient: (v: Client) => void;
  type: "inbound" | "outbound";
  setType: (v: "inbound" | "outbound") => void;
  createdInfo: { agentName: string } | null;
  onSubmit: () => void;
  onOpenInAgentStudio: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={createdInfo ? "Agent Created" : "Create Agent from Template"}
      subtitle={template.name}
      width="max-w-md"
      footer={
        createdInfo ? (
          <>
            <button
              onClick={onClose}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              Stay Here
            </button>
            <FuchsiaButton onClick={onOpenInAgentStudio}>Open in Agent Studio</FuchsiaButton>
          </>
        ) : (
          <>
            <button
              onClick={onClose}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              Cancel
            </button>
            <FuchsiaButton onClick={onSubmit} disabled={!name.trim()}>
              Create Agent
            </FuchsiaButton>
          </>
        )
      }
    >
      {createdInfo ? (
        <p className="text-sm text-ink dark:text-ink-dark">
          <span className="font-semibold">{createdInfo.agentName}</span> was created as a new draft, pre-populated from this template&apos;s flow. Open it in Agent Studio to customize and run through the regression → publish flow.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">Agent name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sunrise College Inbound Admissions"
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">Client</label>
              <ToolbarSelect
                value={client}
                onChange={(v) => setClient(v as Client)}
                options={clients.map((c) => ({ label: c, value: c }))}
                className="w-full [&>select]:w-full"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">Type</label>
              <ToolbarSelect
                value={type}
                onChange={(v) => setType(v as "inbound" | "outbound")}
                options={[
                  { label: "Inbound", value: "inbound" },
                  { label: "Outbound", value: "outbound" },
                ]}
                className="w-full [&>select]:w-full"
              />
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
