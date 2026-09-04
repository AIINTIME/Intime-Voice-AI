"use client";

import { useState } from "react";
import { AlertTriangle, Calendar, Mail, MessageCircle, MessageSquare, Phone, Plus, Trash2, User } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import {
  campaignTargetStages,
  campaignTargetChannels,
  campaignTargets,
  type CampaignTarget,
  type CampaignTargetChannel,
  type CampaignTargetStage,
} from "@/features/campaigns/data/campaigns";
import { useT } from "@/lib/i18n/language-provider";

const priorityStyles: Record<CampaignTarget["priority"], string> = {
  High: "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger",
  Medium:
    "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning",
  Low: "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success",
};

const channelIcon: Record<CampaignTargetChannel, typeof Phone> = {
  Voice: Phone,
  SMS: MessageSquare,
  WhatsApp: MessageCircle,
  Email: Mail,
};

const channelStyles: Record<CampaignTargetChannel, string> = {
  Voice: "bg-accent-blue-50 text-accent-blue-700 dark:bg-accent-blue-500/15 dark:text-accent-blue-300",
  SMS: "bg-accent-violet-50 text-accent-violet-700 dark:bg-accent-violet-500/15 dark:text-accent-violet-300",
  WhatsApp: "bg-accent-teal-50 text-accent-teal-700 dark:bg-accent-teal-500/15 dark:text-accent-teal-300",
  Email: "bg-accent-amber-50 text-accent-amber-700 dark:bg-accent-amber-500/15 dark:text-accent-amber-300",
};

function ChannelBadge({ channel }: { channel: CampaignTargetChannel }) {
  const Icon = channelIcon[channel];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
        channelStyles[channel]
      )}
    >
      <Icon size={10} />
      {channel}
    </span>
  );
}

const emptyForm = {
  title: "",
  campaign: "",
  owner: "",
  dueDate: "",
  priority: "Medium" as CampaignTarget["priority"],
  channel: "Voice" as CampaignTargetChannel,
  stage: "Backlog" as CampaignTargetStage,
};

export function CampaignKanban() {
  const t = useT();
  const [targets, setTargets] = useState<CampaignTarget[]>(campaignTargets);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<CampaignTargetStage | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<CampaignTarget | null>(null);

  const moveTarget = (id: string, stage: CampaignTargetStage) => {
    setTargets((prev) =>
      prev.map((target) => (target.id === id ? { ...target, stage } : target))
    );
  };

  const resetForm = () => setForm(emptyForm);

  const handleCreate = () => {
    if (!form.title.trim() || !form.campaign.trim() || !form.owner.trim() || !form.dueDate.trim()) return;
    const target: CampaignTarget = {
      id: `t_${Date.now()}`,
      title: form.title.trim(),
      campaign: form.campaign.trim(),
      owner: form.owner.trim(),
      dueDate: form.dueDate.trim(),
      priority: form.priority,
      stage: form.stage,
      channel: form.channel,
    };
    setTargets((prev) => [target, ...prev]);
    setNewOpen(false);
    resetForm();
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    setTargets((prev) => prev.filter((target) => target.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {t("campaigns.kanban.ticketCount", "{count} ticket{plural} across {stages} stages")
            .replace("{count}", String(targets.length))
            .replace("{plural}", targets.length === 1 ? "" : "s")
            .replace("{stages}", String(campaignTargetStages.length))}
        </p>
        <button
          onClick={() => setNewOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-gradient-accent px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-105 active:shadow-neu-pressed"
        >
          <Plus size={15} /> {t("campaigns.kanban.newTicket", "New Ticket")}
        </button>
      </div>

      <div className="grid h-full min-h-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {campaignTargetStages.map((stage) => {
          const stageTargets = targets.filter((target) => target.stage === stage);
          const isDragOver = dragOverStage === stage;

          return (
            <div
              key={stage}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverStage(stage);
              }}
              onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                if (draggingId) moveTarget(draggingId, stage);
                setDraggingId(null);
                setDragOverStage(null);
              }}
              className={cn(
                "flex min-h-0 flex-col gap-3 rounded-2xl border-2 bg-ink/[0.02] p-3 transition-colors duration-150 dark:bg-white/[0.02]",
                isDragOver
                  ? "border-dashed border-accent-violet-400 bg-accent-violet-50/60 dark:bg-accent-violet-500/10"
                  : "border-ink/10 dark:border-white/10"
              )}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-ink/10 px-1 pb-2 dark:border-white/10">
                <h4 className="font-display text-sm font-bold text-ink dark:text-ink-dark">
                  {stage}
                </h4>
                <span className="rounded-full bg-base px-2 py-0.5 text-[11px] font-semibold text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
                  {stageTargets.length}
                </span>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
                {stageTargets.map((target) => (
                  <GlassCard
                    key={target.id}
                    draggable
                    onDragStart={() => setDraggingId(target.id)}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverStage(null);
                    }}
                    className={cn(
                      "group relative cursor-grab flex-col gap-2 p-4 active:cursor-grabbing",
                      draggingId === target.id && "opacity-40"
                    )}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(target);
                      }}
                      className="absolute right-2 top-2 rounded-lg p-1 text-ink-muted opacity-0 transition-opacity duration-150 hover:bg-status-danger-bg hover:text-status-danger-text group-hover:opacity-100 dark:hover:bg-status-danger/15 dark:hover:text-status-danger"
                      aria-label={t("campaigns.kanban.deleteTicket", "Delete ticket")}
                      title={t("campaigns.kanban.deleteTicket", "Delete ticket")}
                    >
                      <Trash2 size={13} />
                    </button>

                    <div className="flex items-start justify-between gap-2 pr-5">
                      <p className="text-sm font-semibold leading-snug text-ink dark:text-ink-dark">
                        {target.title}
                      </p>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          priorityStyles[target.priority]
                        )}
                      >
                        {target.priority}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ChannelBadge channel={target.channel} />
                    </div>
                    <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                      {target.campaign}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-ink-muted dark:text-ink-dark-muted">
                      <span className="flex items-center gap-1">
                        <User size={12} />
                        {target.owner}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar size={12} />
                        {target.dueDate}
                      </span>
                    </div>
                  </GlassCard>
                ))}

                {stageTargets.length === 0 && (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-ink/10 py-6 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                    {t("campaigns.kanban.dropHere", "Drop here")}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* New Ticket modal */}
      <Modal
        open={newOpen}
        onClose={() => {
          setNewOpen(false);
          resetForm();
        }}
        title={t("campaigns.kanban.newTicketModal.title", "New Ticket")}
        subtitle={t("campaigns.kanban.newTicketModal.subtitle", "Campaign Management")}
        width="max-h-[85vh] max-w-lg"
        footer={
          <>
            <button
              onClick={() => {
                setNewOpen(false);
                resetForm();
              }}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              onClick={handleCreate}
              disabled={!form.title.trim() || !form.campaign.trim() || !form.owner.trim() || !form.dueDate.trim()}
              className="flex items-center gap-2 rounded-xl bg-gradient-accent px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-105 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("campaigns.kanban.createTicket", "Create Ticket")}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.title", "Title")}</label>
            <input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder={t("campaigns.kanban.form.titlePlaceholder", "e.g. Launch Diwali outbound campaign")}
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.campaign", "Campaign")}</label>
            <input
              value={form.campaign}
              onChange={(e) => setForm((f) => ({ ...f, campaign: e.target.value }))}
              placeholder={t("campaigns.kanban.form.campaignPlaceholder", "e.g. Fall Admissions Push")}
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.owner", "Owner")}</label>
              <input
                value={form.owner}
                onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
                placeholder={t("campaigns.kanban.form.ownerPlaceholder", "e.g. HIT Outbound Admissions")}
                className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.dueDate", "Due Date")}</label>
              <input
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                placeholder={t("campaigns.kanban.form.dueDatePlaceholder", "e.g. Aug 30")}
                className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.priority", "Priority")}</label>
              <select
                value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as CampaignTarget["priority"] }))}
                className="w-full appearance-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              >
                <option value="Low">{t("campaigns.kanban.priority.low", "Low")}</option>
                <option value="Medium">{t("campaigns.kanban.priority.medium", "Medium")}</option>
                <option value="High">{t("campaigns.kanban.priority.high", "High")}</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.channel", "Channel")}</label>
              <select
                value={form.channel}
                onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value as CampaignTargetChannel }))}
                className="w-full appearance-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              >
                {campaignTargetChannels.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.kanban.form.stage", "Stage")}</label>
              <select
                value={form.stage}
                onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value as CampaignTargetStage }))}
                className="w-full appearance-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
              >
                {campaignTargetStages.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete confirm modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t("campaigns.kanban.deleteModal.title", "Delete Ticket")}
        subtitle={deleteTarget?.title}
        width="max-w-md"
        footer={
          <>
            <button
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              onClick={handleDelete}
              className="rounded-xl bg-status-danger px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-95"
            >
              {t("campaigns.kanban.deleteModal.confirm", "Delete Ticket")}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-status-danger-bg dark:bg-status-danger/15">
            <AlertTriangle size={15} className="text-status-danger-text dark:text-status-danger" />
          </div>
          <p className="text-sm text-ink dark:text-ink-dark">
            {t("campaigns.kanban.deleteModal.body", "This ticket will be permanently removed from the board. This action cannot be undone.")}
          </p>
        </div>
      </Modal>
    </div>
  );
}
