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
} from "@/features/second-brain/components/second-brain-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { FlowTab } from "@/features/agent-studio/components/agent-builder/tabs/flow-tab";
import { agents } from "@mock/agent-studio/agent-studio";
import { clients, type Client } from "@mock/calls/calls";
import {
  flowTemplates as initialTemplates,
  flowTemplateCategories,
  fmtRelative,
  type FlowTemplate,
  type FlowTemplateCategory,
} from "@mock/second-brain/second-brain";
import { useT } from "@/lib/i18n/language-provider";
import { EditOnly } from "@/lib/auth/use-access";

const categoryLabelMeta: Record<FlowTemplateCategory, { key: string; fallback: string }> = {
  "inbound-admissions": { key: "secondBrain.templateBuilders.category.inboundAdmissions", fallback: "Inbound Admissions" },
  "outbound-admissions": { key: "secondBrain.templateBuilders.category.outboundAdmissions", fallback: "Outbound Admissions" },
  "fee-reminder": { key: "secondBrain.templateBuilders.category.feeReminder", fallback: "Fee Reminder" },
  "support-concierge": { key: "secondBrain.templateBuilders.category.supportConcierge", fallback: "Support Concierge" },
};

export default function TemplateBuildersPage() {
  const t = useT();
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
        <SecondBrainPageHeader title={detail.name} subtitle={t("secondBrain.templateBuilders.editorSubtitle", "Second Brain · Template Builders")} />
        <ToolbarRow>
          <button
            onClick={() => setDetail(null)}
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink max-sm:min-h-10"
          >
            <ArrowLeft size={15} /> {t("secondBrain.templateBuilders.backToList", "Back to Template Builders")}
          </button>
          <StatusPill status="neutral">{t(categoryLabelMeta[detail.category].key, categoryLabelMeta[detail.category].fallback)}</StatusPill>
          <EditOnly sub="second_brain.template_builders">
            <div className="ml-auto max-sm:ml-0 max-sm:w-full">
              <FuchsiaButton onClick={() => openCreate(detail)} className="px-5 py-2.5 text-[15px] shadow-lg max-sm:w-full max-sm:justify-center">
                <Sparkles size={15} /> {t("secondBrain.templateBuilders.createAgentFromTemplate", "Create Agent from Template")}
              </FuchsiaButton>
            </div>
          </EditOnly>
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
      <SecondBrainPageHeader title={t("secondBrain.templateBuilders.title", "Template Builders")} subtitle={t("secondBrain.title", "Second Brain")} />

      <ToolbarRow>
        <ToolbarSelect
          value={categoryFilter}
          onChange={(v) => setCategoryFilter(v as FlowTemplateCategory | "all")}
          className="max-sm:[&>select]:min-h-10"
          options={[{ label: t("secondBrain.templateBuilders.allCategories", "All categories"), value: "all" }, ...flowTemplateCategories.map((c) => ({ label: c.label, value: c.value }))]}
        />
        <EditOnly sub="second_brain.template_builders">
          <div className="ml-auto max-sm:w-full">
            <FuchsiaButton onClick={() => {}} className="max-sm:w-full max-sm:justify-center">
              <Plus size={14} /> {t("secondBrain.templateBuilders.newTemplate", "New Template")}
            </FuchsiaButton>
          </div>
        </EditOnly>
      </ToolbarRow>

      <ContentRegion className="px-3.5 py-3 sm:px-6 sm:py-4">
        {/* Below md each row becomes a stacked card instead of a table row. */}
        <table className="w-full table-fixed border-collapse text-sm max-md:block">
          <colgroup>
            <col className="w-[32%]" />
            <col className="w-[22%]" />
            <col className="w-[18%]" />
            <col className="w-[18%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead className="max-md:hidden">
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted">
              <th className="px-3 py-3 font-medium">{t("secondBrain.templateBuilders.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.templateBuilders.table.category", "Category")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.templateBuilders.table.usedBy", "Used By")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.templateBuilders.table.lastEdited", "Last Edited")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="max-md:flex max-md:flex-col max-md:gap-2.5">
            {filtered.map((tpl) => (
              <tr
                key={tpl.id}
                onClick={() => setDetail(tpl)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-violet-50/40 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2.5 max-md:gap-y-2 max-md:rounded-2xl max-md:border max-md:border-white/80 max-md:bg-white/55 max-md:p-3"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink max-md:w-full max-md:p-0 max-md:text-[14.5px] max-md:font-bold" title={tpl.name}>
                  {tpl.name}
                </td>
                <td className="px-3 py-2.5 max-md:p-0">
                  <StatusPill status="neutral">{t(categoryLabelMeta[tpl.category].key, categoryLabelMeta[tpl.category].fallback)}</StatusPill>
                </td>
                <td className="px-3 py-2.5 max-md:p-0" onClick={(e) => e.stopPropagation()}>
                  <UsedByChip count={tpl.usedByAgentIds.length} onClick={() => setUsedByTarget(tpl)} />
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:p-0 max-md:text-[12.5px]">{fmtRelative(tpl.updatedAt)}</td>
                <td className="px-3 py-2.5 text-right max-md:ml-auto max-md:p-0">
                  <EditOnly sub="second_brain.template_builders">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetail(tpl);
                        openCreate(tpl);
                      }}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-accent-violet-700 transition-colors hover:bg-accent-violet-50 max-md:min-h-10 max-md:px-3"
                    >
                      {t("secondBrain.templateBuilders.createAgent", "Create Agent")}
                    </button>
                  </EditOnly>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr className="max-md:block">
                <td colSpan={5} className="px-3 py-10 text-center text-sm text-ink-muted max-md:w-full">
                  {t("secondBrain.templateBuilders.noResults", "No templates match this filter.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>

      <Drawer open={!!usedByTarget} onClose={() => setUsedByTarget(null)} title={t("secondBrain.templateBuilders.usedByTitle", "Used By")} subtitle={usedByTarget?.name} width="w-[420px]">
        {usedByTarget && (
          <div className="flex flex-col gap-2 px-4 py-5 sm:px-6">
            {usedByAgentNames(usedByTarget.usedByAgentIds).length === 0 ? (
              <p className="text-sm text-ink-muted">{t("secondBrain.templateBuilders.noAgentsSeeded", "Not yet used to seed any agent.")}</p>
            ) : (
              usedByAgentNames(usedByTarget.usedByAgentIds).map((name) => (
                <div key={name} className="rounded-xl border border-ink/10 px-3 py-2.5 text-sm text-ink">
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
  const t = useT();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={createdInfo ? t("secondBrain.templateBuilders.agentCreated", "Agent Created") : t("secondBrain.templateBuilders.createAgentFromTemplate", "Create Agent from Template")}
      subtitle={template.name}
      width="max-w-md"
      footer={
        createdInfo ? (
          <>
            <button
              onClick={onClose}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm max-sm:min-h-10"
            >
              {t("secondBrain.templateBuilders.stayHere", "Stay Here")}
            </button>
            <FuchsiaButton onClick={onOpenInAgentStudio}>{t("secondBrain.templateBuilders.openInAgentStudio", "Open in Agent Studio")}</FuchsiaButton>
          </>
        ) : (
          <>
            <button
              onClick={onClose}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm max-sm:min-h-10"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <FuchsiaButton onClick={onSubmit} disabled={!name.trim()}>
              {t("secondBrain.templateBuilders.createAgent", "Create Agent")}
            </FuchsiaButton>
          </>
        )
      }
    >
      {createdInfo ? (
        <p className="text-sm text-ink">
          <span className="font-semibold">{createdInfo.agentName}</span> {t("secondBrain.templateBuilders.createdInfoText", "was created as a new draft, pre-populated from this template's flow. Open it in Agent Studio to customize and run through the regression → publish flow.")}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("secondBrain.templateBuilders.agentName", "Agent name")}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("secondBrain.templateBuilders.agentNamePlaceholder", "e.g. Sunrise College Inbound Admissions")}
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted max-sm:min-h-10"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("secondBrain.templateBuilders.client", "Client")}</label>
              <ToolbarSelect
                value={client}
                onChange={(v) => setClient(v as Client)}
                options={clients.map((c) => ({ label: c, value: c }))}
                className="w-full [&>select]:w-full max-sm:[&>select]:min-h-10"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("secondBrain.templateBuilders.type", "Type")}</label>
              <ToolbarSelect
                value={type}
                onChange={(v) => setType(v as "inbound" | "outbound")}
                options={[
                  { label: t("secondBrain.templateBuilders.inbound", "Inbound"), value: "inbound" },
                  { label: t("secondBrain.templateBuilders.outbound", "Outbound"), value: "outbound" },
                ]}
                className="w-full [&>select]:w-full max-sm:[&>select]:min-h-10"
              />
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
