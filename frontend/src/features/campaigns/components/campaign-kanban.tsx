"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  EllipsisVertical,
  FileSearch,
  Filter,
  Flag,
  FileText,
  KanbanSquare,
  List as ListIcon,
  Loader,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  Radio,
  Search,
  Trash2,
  User,
  ArrowRightLeft,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { MenuItem, PopoverMenu, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { DialogFooter, FormField, GlassDialog, IconField, SelectField, fieldBase } from "@/features/telephony/components/telephony-ui";
import { cn } from "@/lib/utils";
import {
  campaignTargetStages,
  campaignTargetChannels,
  campaignTargets,
  type CampaignTarget,
  type CampaignTargetChannel,
  type CampaignTargetStage,
} from "@mock/campaigns/campaigns";
import { useT } from "@/lib/i18n/language-provider";
import { EditOnly, useCanEdit } from "@/lib/auth/use-access";

type ViewMode = "kanban" | "list";
type Priority = CampaignTarget["priority"];
const PRIORITIES: Priority[] = ["High", "Medium", "Low"];

const priorityStyles: Record<Priority, string> = {
  High: "bg-[#ef4444]/[0.12] text-[#dc2626]",
  Medium: "bg-[#f59e0b]/[0.18] text-[#b45309]",
  Low: "bg-status-success-bg text-status-success-text",
};

const channelIcon: Record<CampaignTargetChannel, typeof Phone> = {
  Voice: Phone,
  SMS: MessageSquare,
  WhatsApp: MessageCircle,
  Email: Mail,
};

const channelText: Record<CampaignTargetChannel, string> = {
  Voice: "text-accent-blue-600",
  SMS: "text-accent-blue-600",
  WhatsApp: "text-status-success-text",
  Email: "text-[#d97706]",
};

// Each stage gets its own tint for its column, header and list pill.
const stageStyles: Record<CampaignTargetStage, { icon: typeof Phone; column: string; head: string; iconCls: string; pill: string }> = {
  Backlog: {
    icon: ClipboardList,
    column: "bg-[linear-gradient(180deg,rgba(98,120,109,0.12),rgba(255,255,255,0.55))] border-[#62786d]/20",
    head: "bg-[#62786d]/[0.12]",
    iconCls: "text-[#62786d]",
    pill: "bg-[#62786d]/[0.12] text-[#46584f]",
  },
  "In Progress": {
    icon: Loader,
    column: "bg-[linear-gradient(180deg,rgba(41,123,85,0.12),rgba(255,255,255,0.55))] border-accent-blue-500/20",
    head: "bg-accent-blue-500/[0.14]",
    iconCls: "text-accent-blue-600",
    pill: "bg-accent-blue-500/[0.12] text-accent-blue-700",
  },
  "In Review": {
    icon: FileSearch,
    column: "bg-[linear-gradient(180deg,rgba(245,158,11,0.14),rgba(255,255,255,0.55))] border-[#f59e0b]/25",
    head: "bg-[#f59e0b]/[0.16]",
    iconCls: "text-[#d97706]",
    pill: "bg-[#f59e0b]/[0.18] text-[#b45309]",
  },
  Done: {
    icon: CheckCircle2,
    column: "bg-[linear-gradient(180deg,rgba(34,197,94,0.14),rgba(255,255,255,0.55))] border-status-success/25",
    head: "bg-status-success/[0.15]",
    iconCls: "text-status-success-text",
    pill: "bg-status-success-bg text-status-success-text",
  },
};

const emptyForm = {
  title: "",
  campaign: "",
  owner: "",
  dueDate: "",
  priority: "Medium" as Priority,
  channel: "Voice" as CampaignTargetChannel,
  stage: "Backlog" as CampaignTargetStage,
};

function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-3 py-0.5 text-[12px] font-semibold", className)}>{children}</span>;
}

export function CampaignKanban() {
  const t = useT();
  const canEdit = useCanEdit("campaign_management.main");
  const [targets, setTargets] = useState<CampaignTarget[]>(campaignTargets);
  const [view, setView] = useState<ViewMode>("kanban");
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<Priority[]>([]);
  const [channelFilter, setChannelFilter] = useState<CampaignTargetChannel[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<CampaignTargetStage | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<CampaignTarget | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter((tg) => {
      if (priorityFilter.length && !priorityFilter.includes(tg.priority)) return false;
      if (channelFilter.length && !channelFilter.includes(tg.channel)) return false;
      if (q && !`${tg.title} ${tg.campaign} ${tg.owner}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [targets, search, priorityFilter, channelFilter]);

  const activeFilters = priorityFilter.length + channelFilter.length;
  const moveTarget = (id: string, stage: CampaignTargetStage) => setTargets((prev) => prev.map((tg) => (tg.id === id ? { ...tg, stage } : tg)));
  const toggleIn = <T,>(set: React.Dispatch<React.SetStateAction<T[]>>) => (v: T) => set((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));

  const openNew = (stage: CampaignTargetStage = "Backlog") => {
    setForm({ ...emptyForm, stage });
    setNewOpen(true);
  };
  const closeNew = () => {
    setNewOpen(false);
    setForm(emptyForm);
  };
  const canCreate = form.title.trim() && form.campaign.trim() && form.owner.trim() && form.dueDate.trim();

  const handleCreate = () => {
    if (!canCreate) return;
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
    closeNew();
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    setTargets((prev) => prev.filter((tg) => tg.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  const ticketMenu = (target: CampaignTarget) => (
    <PopoverMenu
      align="right"
      panelClassName="w-48"
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
          aria-label={t("campaigns.kanban.ticketOptions", "Ticket options")}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-accent-violet-500/10 max-sm:h-10 max-sm:w-10"
        >
          <EllipsisVertical size={16} />
        </button>
      )}
    >
      {(close) => (
        <>
          {campaignTargetStages
            .filter((s) => s !== target.stage)
            .map((s) => (
              <MenuItem
                key={s}
                onClick={() => {
                  close();
                  moveTarget(target.id, s);
                }}
              >
                <span className="flex items-center gap-2">
                  <ArrowRightLeft size={14} /> {t("campaigns.kanban.moveTo", "Move to")} {s}
                </span>
              </MenuItem>
            ))}
          <MenuItem
            onClick={() => {
              close();
              setDeleteTarget(target);
            }}
          >
            <span className="flex items-center gap-2 text-[#dc2626]">
              <Trash2 size={14} /> {t("campaigns.kanban.deleteTicket", "Delete ticket")}
            </span>
          </MenuItem>
        </>
      )}
    </PopoverMenu>
  );

  const viewButton = (mode: ViewMode, label: string, Icon: typeof Phone) => (
    <button
      type="button"
      onClick={() => setView(mode)}
      aria-pressed={view === mode}
      className={cn(
        "flex h-10 items-center gap-2 rounded-xl border px-4 text-[13.5px] transition-all duration-200 ease-soft",
        view === mode
          ? "border-white bg-white font-semibold text-accent-blue-700 shadow-[0_6px_16px_rgba(41,123,85,0.14)]"
          : "border-transparent font-medium text-ink-muted hover:bg-white/70"
      )}
    >
      <Icon size={16} /> {label}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto">
      <TopBar
        title={t("campaigns.management.title", "Campaign Management")}
        subtitle={t("campaigns.management.subtitle", "Track and manage campaign requests across different stages.")}
        actions={
          <div className="flex items-center gap-1 rounded-[14px] bg-white/40 p-1">
            {viewButton("kanban", t("campaigns.management.kanban", "Kanban"), KanbanSquare)}
            {viewButton("list", t("campaigns.management.list", "List"), ListIcon)}
          </div>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 max-lg:flex-none max-sm:gap-3 max-sm:p-3">
        {/* ---- toolbar ---- */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="glass-pill flex h-11 min-w-[260px] max-w-[480px] flex-1 max-sm:min-w-0 max-sm:max-w-none max-sm:basis-full items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("campaigns.kanban.searchPlaceholder", "Search tickets by title, owner, or campaign...")}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>

          <div className="ml-auto flex items-center gap-3 max-sm:ml-0 max-sm:grid max-sm:w-full max-sm:auto-cols-fr max-sm:grid-flow-col">
            <PopoverMenu
              align="right"
              panelClassName="w-56"
              trigger={({ open, toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  className={cn("glass-pill relative flex h-11 items-center gap-2 rounded-[14px] px-4 text-[13.5px] font-medium text-ink max-sm:w-full max-sm:justify-center", activeFilters > 0 && "border-accent-violet-500")}
                >
                  <Filter size={16} className="text-accent-violet-600" /> {t("campaigns.kanban.filter", "Filter")}
                  {activeFilters > 0 && <span className="rounded-full bg-accent-blue-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">{activeFilters}</span>}
                </button>
              )}
            >
              {() => (
                <>
                  <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
                    <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted">{t("campaigns.kanban.form.priority", "Priority")}</span>
                    {activeFilters > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPriorityFilter([]);
                          setChannelFilter([]);
                        }}
                        className="text-[11.5px] font-semibold text-accent-violet-600 hover:underline"
                      >
                        {t("calls.formControls.clear", "Clear")}
                      </button>
                    )}
                  </div>
                  {PRIORITIES.map((p) => (
                    <MenuItem key={p} onClick={() => toggleIn(setPriorityFilter)(p)} active={priorityFilter.includes(p)}>
                      {p}
                    </MenuItem>
                  ))}
                  <p className="px-2.5 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted">{t("campaigns.kanban.form.channel", "Channel")}</p>
                  {campaignTargetChannels.map((c) => (
                    <MenuItem key={c} onClick={() => toggleIn(setChannelFilter)(c)} active={channelFilter.includes(c)}>
                      {c}
                    </MenuItem>
                  ))}
                </>
              )}
            </PopoverMenu>
            <EditOnly sub="campaign_management.main">
              <button type="button" onClick={() => openNew()} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px] max-sm:w-full max-sm:justify-center")}>
                <Plus size={16} /> {t("campaigns.kanban.newTicket", "New Ticket")}
              </button>
            </EditOnly>
          </div>
        </div>

        {/* ---- kanban ---- */}
        {view === "kanban" && (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 max-sm:flex max-sm:h-[68dvh] max-sm:min-h-[420px] max-sm:flex-none max-sm:snap-x max-sm:snap-mandatory max-sm:gap-3 max-sm:overflow-x-auto max-sm:pb-2">
            {campaignTargetStages.map((stage) => {
              const stageTargets = filtered.filter((tg) => tg.stage === stage);
              const isDragOver = dragOverStage === stage;
              const style = stageStyles[stage];
              const StageIcon = style.icon;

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
                    if (canEdit && draggingId) moveTarget(draggingId, stage);
                    setDraggingId(null);
                    setDragOverStage(null);
                  }}
                  className={cn(
                    "flex min-h-0 flex-col overflow-hidden rounded-[20px] border transition-colors duration-150 max-sm:w-[84%] max-sm:shrink-0 max-sm:snap-center",
                    style.column,
                    isDragOver && "border-dashed border-accent-violet-500"
                  )}
                >
                  <div className={cn("flex shrink-0 items-center gap-3 px-4 py-3.5", style.head)}>
                    <StageIcon size={18} className={style.iconCls} />
                    <h4 className="font-display text-[15px] font-bold text-ink">{stage}</h4>
                    <span className="ml-auto flex h-7 min-w-7 items-center justify-center rounded-full bg-white/90 px-2 text-[12.5px] font-bold text-ink">{stageTargets.length}</span>
                    {canEdit && (
                      <PopoverMenu
                        align="right"
                        panelClassName="w-44"
                        trigger={({ toggle }) => (
                          <button
                            type="button"
                            onClick={toggle}
                            aria-label={t("campaigns.kanban.columnOptions", "Column options")}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[#345746] transition-colors hover:bg-white/60 max-sm:h-10 max-sm:w-10"
                          >
                            <EllipsisVertical size={16} />
                          </button>
                        )}
                      >
                        {(close) => (
                          <MenuItem
                            onClick={() => {
                              close();
                              openNew(stage);
                            }}
                          >
                            <span className="flex items-center gap-2">
                              <Plus size={14} /> {t("campaigns.kanban.addTicketHere", "Add ticket here")}
                            </span>
                          </MenuItem>
                        )}
                      </PopoverMenu>
                    )}
                  </div>

                  <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                    {stageTargets.map((target) => {
                      const ChIcon = channelIcon[target.channel];
                      return (
                        <div
                          key={target.id}
                          draggable={canEdit}
                          onDragStart={() => setDraggingId(target.id)}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverStage(null);
                          }}
                          className={cn(
                            "cursor-grab rounded-[16px] border border-white bg-white/85 p-4 shadow-[0_6px_16px_rgba(41,123,85,0.08)] transition-[transform,box-shadow,opacity] duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(41,123,85,0.14)] active:cursor-grabbing",
                            draggingId === target.id && "opacity-40"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[14.5px] font-bold leading-snug text-ink">{target.title}</p>
                            {canEdit && ticketMenu(target)}
                          </div>
                          <Chip className={cn("mt-2", priorityStyles[target.priority])}>{target.priority}</Chip>
                          <div className="mt-3 flex flex-col gap-2 text-[13px] text-ink-muted">
                            <span className={cn("flex items-center gap-2 font-semibold", channelText[target.channel])}>
                              <ChIcon size={15} /> {target.channel}
                            </span>
                            <span className="flex items-center gap-2">
                              <Megaphone size={15} className="shrink-0" /> <span className="truncate">{target.campaign}</span>
                            </span>
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <User size={15} className="shrink-0" /> <span className="truncate">{target.owner}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5 text-[12.5px]">
                                <Calendar size={14} /> {target.dueDate}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {stageTargets.length === 0 && (
                      <div className="flex flex-1 items-center justify-center rounded-[14px] border border-dashed border-ink/15 py-6 text-[13px] text-ink-muted">
                        {targets.length > 0 && filtered.length === 0 ? t("campaigns.kanban.noMatches", "No matches") : t("campaigns.kanban.dropHere", "Drop here")}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ---- list ---- */}
        {view === "list" && (
          <section className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden max-lg:min-h-[220px]">
            <div className="grid shrink-0 max-md:hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.6fr)_minmax(0,0.8fr)_44px] items-center gap-3 border-b border-accent-violet-500/10 px-5 py-3.5 text-[12.5px] font-bold text-[#345746]">
              <span>{t("campaigns.kanban.form.title", "Title")}</span>
              <span>{t("campaigns.kanban.form.stage", "Stage")}</span>
              <span>{t("campaigns.kanban.form.priority", "Priority")}</span>
              <span>{t("campaigns.kanban.form.channel", "Channel")}</span>
              <span>{t("campaigns.kanban.form.campaign", "Campaign")}</span>
              <span>{t("campaigns.kanban.form.owner", "Owner")}</span>
              <span>{t("campaigns.kanban.form.dueDate", "Due Date")}</span>
              <span />
            </div>
            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="py-16 text-center text-[13.5px] text-ink-muted">{t("campaigns.kanban.noMatches", "No matches")}</p>
              ) : (
                filtered.map((target) => {
                  const ChIcon = channelIcon[target.channel];
                  return (
                    <div
                      key={target.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-accent-violet-500/[0.07] px-4 py-3 transition-colors last:border-b-0 hover:bg-white/55 md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.6fr)_minmax(0,0.8fr)_44px] md:gap-3 md:px-5"
                    >
                      <span className="truncate text-[14px] font-bold text-ink max-md:min-w-0 max-md:flex-1" title={target.title}>
                        {target.title}
                      </span>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 max-md:order-2 max-md:basis-full md:contents">
                      <span>
                        <Chip className={stageStyles[target.stage].pill}>{target.stage}</Chip>
                      </span>
                      <span>
                        <Chip className={priorityStyles[target.priority]}>{target.priority}</Chip>
                      </span>
                      <span className={cn("flex items-center gap-2 text-[13px] font-semibold", channelText[target.channel])}>
                        <ChIcon size={15} /> {target.channel}
                      </span>
                      <span className="truncate text-[13.5px] text-ink-muted max-md:max-w-full">
                        <Megaphone size={13} className="mr-1.5 inline md:hidden" />
                        {target.campaign}
                      </span>
                      <span className="truncate text-[13.5px] text-ink-muted max-md:max-w-full">
                        <User size={13} className="mr-1.5 inline md:hidden" />
                        {target.owner}
                      </span>
                      <span className="text-[13.5px] text-ink-muted">
                        <Calendar size={13} className="mr-1.5 inline md:hidden" />
                        {target.dueDate}
                      </span>
                      </div>
                      <div className="flex justify-end max-md:order-1">{canEdit && ticketMenu(target)}</div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}
      </div>

      {/* ---- new ticket ---- */}
      <GlassDialog
        open={newOpen}
        onClose={closeNew}
        icon={Plus}
        width="max-w-[560px]"
        title={t("campaigns.kanban.newTicketModal.title", "New Ticket")}
        subtitle={t("campaigns.kanban.newTicketModal.subtitle", "Campaign Management")}
        footer={<DialogFooter onCancel={closeNew} onConfirm={handleCreate} disabled={!canCreate} confirmLabel={t("campaigns.kanban.createTicket", "Create Ticket")} />}
      >
        <FormField label={t("campaigns.kanban.form.title", "Title")} required>
          <IconField icon={FileText}>
            <input
              autoComplete="off"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder={t("campaigns.kanban.form.titlePlaceholder", "e.g. Launch Diwali outbound campaign")}
              className={fieldBase}
            />
          </IconField>
        </FormField>
        <FormField label={t("campaigns.kanban.form.campaign", "Campaign")} required>
          <IconField icon={Megaphone}>
            <input
              autoComplete="off"
              value={form.campaign}
              onChange={(e) => setForm((f) => ({ ...f, campaign: e.target.value }))}
              placeholder={t("campaigns.kanban.form.campaignPlaceholder", "e.g. Fall Admissions Push")}
              className={fieldBase}
            />
          </IconField>
        </FormField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label={t("campaigns.kanban.form.owner", "Owner")} required>
            <IconField icon={User}>
              <input
                autoComplete="off"
                value={form.owner}
                onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
                placeholder={t("campaigns.kanban.form.ownerPlaceholder", "e.g. HIT Outbound Admissions")}
                className={fieldBase}
              />
            </IconField>
          </FormField>
          <FormField label={t("campaigns.kanban.form.dueDate", "Due Date")} required>
            <IconField icon={Calendar}>
              <input
                autoComplete="off"
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                placeholder={t("campaigns.kanban.form.dueDatePlaceholder", "e.g. Aug 30")}
                className={fieldBase}
              />
            </IconField>
          </FormField>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormField label={t("campaigns.kanban.form.priority", "Priority")}>
            <SelectField icon={Flag} value={form.priority} onChange={(v) => setForm((f) => ({ ...f, priority: v as Priority }))}>
              <option value="Low">{t("campaigns.kanban.priority.low", "Low")}</option>
              <option value="Medium">{t("campaigns.kanban.priority.medium", "Medium")}</option>
              <option value="High">{t("campaigns.kanban.priority.high", "High")}</option>
            </SelectField>
          </FormField>
          <FormField label={t("campaigns.kanban.form.channel", "Channel")}>
            <SelectField icon={Radio} value={form.channel} onChange={(v) => setForm((f) => ({ ...f, channel: v as CampaignTargetChannel }))}>
              {campaignTargetChannels.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </SelectField>
          </FormField>
          <FormField label={t("campaigns.kanban.form.stage", "Stage")}>
            <SelectField icon={KanbanSquare} value={form.stage} onChange={(v) => setForm((f) => ({ ...f, stage: v as CampaignTargetStage }))}>
              {campaignTargetStages.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
          </FormField>
        </div>
      </GlassDialog>

      {/* ---- delete ---- */}
      <GlassDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        icon={AlertTriangle}
        width="max-w-[460px]"
        title={t("campaigns.kanban.deleteModal.title", "Delete Ticket")}
        subtitle={deleteTarget?.title}
        footer={<DialogFooter danger onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} confirmLabel={t("campaigns.kanban.deleteModal.confirm", "Delete Ticket")} />}
      >
        <p className="text-[14px] text-ink">
          {t("campaigns.kanban.deleteModal.body", "This ticket will be permanently removed from the board. This action cannot be undone.")}
        </p>
      </GlassDialog>
    </div>
  );
}
