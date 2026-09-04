"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, Plus } from "lucide-react";
import {
  SupportPageHeader,
  ToolbarRow,
  ContentRegion,
  SlateButton,
  CategoryChip,
} from "@/features/support/components/support-shell";
import { ToolbarSelect, ToolbarSearch } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/lib/i18n/language-provider";
import { calls } from "@/features/calls/data/calls";
import { agents } from "@/features/agent-studio/data/agent-studio";
import {
  tickets as initialTickets,
  ticketComments as initialComments,
  clients,
  teamMembers,
  categoryLabel,
  priorityLabel,
  statusLabel,
  priorityTone,
  statusTone,
  type SupportTicket,
  type TicketComment,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from "@/features/support/data/support";

function fmtRelative(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function CustomerSupportPage() {
  const t = useT();

  const statusOptions: { value: TicketStatus | "all"; label: string }[] = [
    { value: "all", label: t("campaigns.customerSupport.status.all", "All statuses") },
    { value: "open", label: t("campaigns.customerSupport.status.open", "Open") },
    { value: "in-progress", label: t("campaigns.customerSupport.status.inProgress", "In Progress") },
    { value: "waiting-on-client", label: t("campaigns.customerSupport.status.waitingOnClient", "Waiting on Client") },
    { value: "resolved", label: t("campaigns.customerSupport.status.resolved", "Resolved") },
    { value: "closed", label: t("campaigns.customerSupport.status.closed", "Closed") },
  ];

  const priorityOptions: { value: TicketPriority | "all"; label: string }[] = [
    { value: "all", label: t("campaigns.customerSupport.priority.all", "All priorities") },
    { value: "urgent", label: t("campaigns.customerSupport.priority.urgent", "Urgent") },
    { value: "high", label: t("campaigns.customerSupport.priority.high", "High") },
    { value: "medium", label: t("campaigns.customerSupport.priority.medium", "Medium") },
    { value: "low", label: t("campaigns.customerSupport.priority.low", "Low") },
  ];

  const categoryOptions: { value: TicketCategory; label: string }[] = [
    { value: "bug", label: t("campaigns.customerSupport.category.bug", "Bug") },
    { value: "billing", label: t("campaigns.customerSupport.category.billing", "Billing") },
    { value: "feature-request", label: t("campaigns.customerSupport.category.featureRequest", "Feature Request") },
    { value: "agent-quality", label: t("campaigns.customerSupport.category.agentQuality", "Agent Quality") },
    { value: "general", label: t("campaigns.customerSupport.category.general", "General") },
  ];

  const [ticketList, setTicketList] = useState<SupportTicket[]>(initialTickets);
  const [comments, setComments] = useState<TicketComment[]>(initialComments);

  const [statusFilter, setStatusFilter] = useState<TicketStatus | "all">("all");
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | "all">("all");
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const [commentDraft, setCommentDraft] = useState("");
  const [commentIsReply, setCommentIsReply] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New ticket form state
  const [nfSubject, setNfSubject] = useState("");
  const [nfDescription, setNfDescription] = useState("");
  const [nfClient, setNfClient] = useState<string>(clients[0]);
  const [nfCategory, setNfCategory] = useState<TicketCategory>("general");
  const [nfPriority, setNfPriority] = useState<TicketPriority>("medium");
  const [nfReportedBy, setNfReportedBy] = useState("");
  const [nfRelatedType, setNfRelatedType] = useState<"none" | "call" | "agent">("none");
  const [nfRelatedId, setNfRelatedId] = useState("");

  const filtered = useMemo(() => {
    return ticketList.filter((tk) => {
      if (statusFilter !== "all" && tk.status !== statusFilter) return false;
      if (priorityFilter !== "all" && tk.priority !== priorityFilter) return false;
      if (clientFilter !== "all" && tk.client !== clientFilter) return false;
      if (assigneeFilter !== "all" && tk.assignedTo !== assigneeFilter) return false;
      if (search.trim() && !tk.subject.toLowerCase().includes(search.trim().toLowerCase())) return false;
      return true;
    });
  }, [ticketList, statusFilter, priorityFilter, clientFilter, assigneeFilter, search]);

  const stats = useMemo(() => {
    const open = ticketList.filter((tk) => tk.status === "open" || tk.status === "in-progress" || tk.status === "waiting-on-client").length;
    const urgent = ticketList.filter((tk) => tk.priority === "urgent" && tk.status !== "resolved" && tk.status !== "closed").length;
    const weekAgo = Date.now() - 7 * 86400000;
    const resolvedThisWeek = ticketList.filter((tk) => tk.resolvedAt && new Date(tk.resolvedAt).getTime() >= weekAgo).length;
    const resolvedWithTime = ticketList.filter((tk) => tk.resolvedAt);
    const avgMs =
      resolvedWithTime.length === 0
        ? 0
        : resolvedWithTime.reduce((sum, tk) => sum + (new Date(tk.resolvedAt!).getTime() - new Date(tk.createdAt).getTime()), 0) /
          resolvedWithTime.length;
    const avgHrs = Math.round(avgMs / 3600000);
    return { open, urgent, resolvedThisWeek, avgHrs };
  }, [ticketList]);

  const selected = ticketList.find((tk) => tk.id === selectedId) ?? null;
  const selectedComments = comments.filter((c) => c.ticketId === selectedId);
  const relatedCall = selected?.relatedCallId ? calls.find((c) => c.id === selected.relatedCallId) : null;
  const relatedAgent = selected?.relatedAgentId ? agents.find((a) => a.id === selected.relatedAgentId) : null;

  const updateSelected = (patch: Partial<SupportTicket>) => {
    if (!selectedId) return;
    setTicketList((prev) =>
      prev.map((tk) =>
        tk.id === selectedId
          ? { ...tk, ...patch, updatedAt: new Date().toISOString(), resolvedAt: patch.status === "resolved" || patch.status === "closed" ? new Date().toISOString() : tk.resolvedAt }
          : tk
      )
    );
  };

  const submitComment = () => {
    if (!selectedId || !commentDraft.trim()) return;
    const c: TicketComment = {
      id: `cmt_${Date.now()}`,
      ticketId: selectedId,
      author: "You",
      content: commentDraft.trim(),
      createdAt: new Date().toISOString(),
      isInternalNote: !commentIsReply,
    };
    setComments((prev) => [...prev, c]);
    setCommentDraft("");
    setCommentIsReply(false);
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const resetNewForm = () => {
    setNfSubject("");
    setNfDescription("");
    setNfClient(clients[0]);
    setNfCategory("general");
    setNfPriority("medium");
    setNfReportedBy("");
    setNfRelatedType("none");
    setNfRelatedId("");
  };

  const handleCreate = () => {
    if (!nfSubject.trim() || !nfDescription.trim() || !nfReportedBy.trim()) return;
    const newTicket: SupportTicket = {
      id: `tkt_${Date.now()}`,
      subject: nfSubject.trim(),
      description: nfDescription.trim(),
      client: nfClient as SupportTicket["client"],
      category: nfCategory,
      priority: nfPriority,
      status: "open",
      reportedBy: nfReportedBy.trim(),
      assignedTo: teamMembers[0],
      relatedCallId: nfRelatedType === "call" ? nfRelatedId || null : null,
      relatedAgentId: nfRelatedType === "agent" ? nfRelatedId || null : null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      updatedAt: new Date().toISOString(),
    };
    setTicketList((prev) => [newTicket, ...prev]);
    setNewOpen(false);
    resetNewForm();
  };

  return (
    <>
      <SupportPageHeader
        title={t("campaigns.customerSupport.title", "Customer Support")}
        stats={[
          { label: t("campaigns.customerSupport.stats.openTickets", "Open Tickets"), value: String(stats.open) },
          {
            label: t("campaigns.customerSupport.stats.urgentOverdue", "Urgent/Overdue"),
            value: String(stats.urgent),
            tone: stats.urgent > 0 ? "danger" : "default",
          },
          { label: t("campaigns.customerSupport.stats.resolvedThisWeek", "Resolved This Week"), value: String(stats.resolvedThisWeek) },
          { label: t("campaigns.customerSupport.stats.avgResolutionTime", "Avg Resolution Time"), value: stats.avgHrs > 0 ? `${stats.avgHrs}h` : "—" },
        ]}
      />

      <ToolbarRow>
        <ToolbarSelect value={statusFilter} onChange={(v) => setStatusFilter(v as TicketStatus | "all")} options={statusOptions} />
        <ToolbarSelect value={priorityFilter} onChange={(v) => setPriorityFilter(v as TicketPriority | "all")} options={priorityOptions} />
        <ToolbarSelect
          value={clientFilter}
          onChange={setClientFilter}
          options={[{ label: t("campaigns.customerSupport.filters.allClients", "All Clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <ToolbarSelect
          value={assigneeFilter}
          onChange={setAssigneeFilter}
          options={[{ label: t("campaigns.customerSupport.filters.allAssignees", "All Assignees"), value: "all" }, ...teamMembers.map((m) => ({ label: m, value: m }))]}
        />
        <ToolbarSearch value={search} onChange={setSearch} placeholder={t("campaigns.customerSupport.searchPlaceholder", "Search by subject…")} />
        <div className="ml-auto">
          <SlateButton onClick={() => setNewOpen(true)}>
            <Plus size={15} /> {t("campaigns.customerSupport.newTicket", "New Ticket")}
          </SlateButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[22%]" />
            <col className="w-[12%]" />
            <col className="w-[11%]" />
            <col className="w-[9%]" />
            <col className="w-[13%]" />
            <col className="w-[9%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.subject", "Subject")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.client", "Client")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.category", "Category")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.priority", "Priority")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.status", "Status")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.assignedTo", "Assigned To")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.related", "Related")}</th>
              <th className="px-3 py-3 font-medium">{t("campaigns.customerSupport.table.lastUpdated", "Last Updated")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((ticketRow) => (
              <tr
                key={ticketRow.id}
                onClick={() => setSelectedId(ticketRow.id)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-ink/[0.03] dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={ticketRow.subject}>
                  {ticketRow.subject}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{ticketRow.client}</td>
                <td className="px-3 py-2.5">
                  <CategoryChip>{categoryLabel[ticketRow.category]}</CategoryChip>
                </td>
                <td className="px-3 py-2.5">
                  <StatusPill status={priorityTone[ticketRow.priority]}>{priorityLabel[ticketRow.priority]}</StatusPill>
                </td>
                <td className="px-3 py-2.5">
                  <StatusPill status={statusTone[ticketRow.status]}>{statusLabel[ticketRow.status]}</StatusPill>
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{ticketRow.assignedTo}</td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  {ticketRow.relatedCallId ? (
                    <Link
                      href={`/calls?call=${ticketRow.relatedCallId}`}
                      className="truncate text-xs font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400"
                    >
                      {t("campaigns.customerSupport.table.callLink", "Call ↗")}
                    </Link>
                  ) : ticketRow.relatedAgentId ? (
                    <Link
                      href={`/agent-studio/agents/${ticketRow.relatedAgentId}`}
                      className="truncate text-xs font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400"
                    >
                      {t("campaigns.customerSupport.table.agentLink", "Agent ↗")}
                    </Link>
                  ) : (
                    <span className="text-ink-muted dark:text-ink-dark-muted">—</span>
                  )}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtRelative(ticketRow.updatedAt)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("campaigns.customerSupport.table.empty", "No tickets match this filter.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>

      {/* Ticket detail drawer */}
      <Drawer
        open={!!selected}
        onClose={() => setSelectedId(null)}
        title={selected?.subject ?? ""}
        subtitle={selected ? `${selected.client} · ${t("campaigns.customerSupport.drawer.reportedBy", "Reported by")} ${selected.reportedBy}` : ""}
        width="w-[560px]"
      >
        {selected && (
          <div className="flex flex-col gap-5 px-6 py-5">
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.description", "Description")}</p>
              <p className="rounded-xl bg-base p-3 text-sm text-ink shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark">
                {selected.description}
              </p>
            </div>

            {(relatedCall || relatedAgent) && (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.related", "Related")}</p>
                {relatedCall && (
                  <Link
                    href={`/calls?call=${relatedCall.id}`}
                    className="flex items-center justify-between rounded-xl border border-ink/10 bg-white/70 px-3 py-2.5 text-sm shadow-neu-raised-sm transition-all hover:border-accent-blue-300 dark:border-white/10 dark:bg-white/[0.02]"
                  >
                    <span className="text-ink dark:text-ink-dark">
                      {t("campaigns.customerSupport.drawer.callWith", "Call with")} {relatedCall.contactName} · {fmtDateTime(relatedCall.timestamp)}
                    </span>
                    <span className="text-xs font-medium text-accent-blue-600 dark:text-accent-blue-400">{t("campaigns.customerSupport.drawer.viewInCallHistory", "View in Call History ↗")}</span>
                  </Link>
                )}
                {relatedAgent && (
                  <Link
                    href={`/agent-studio/agents/${relatedAgent.id}`}
                    className="flex items-center justify-between rounded-xl border border-ink/10 bg-white/70 px-3 py-2.5 text-sm shadow-neu-raised-sm transition-all hover:border-accent-blue-300 dark:border-white/10 dark:bg-white/[0.02]"
                  >
                    <span className="text-ink dark:text-ink-dark">{relatedAgent.name}</span>
                    <span className="text-xs font-medium text-accent-blue-600 dark:text-accent-blue-400">{t("campaigns.customerSupport.drawer.viewInAgentStudio", "View in Agent Studio ↗")}</span>
                  </Link>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.status", "Status")}</label>
                <ToolbarSelect
                  value={selected.status}
                  onChange={(v) => updateSelected({ status: v as TicketStatus })}
                  options={statusOptions.filter((o) => o.value !== "all") as { value: string; label: string }[]}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.priority", "Priority")}</label>
                <ToolbarSelect
                  value={selected.priority}
                  onChange={(v) => updateSelected({ priority: v as TicketPriority })}
                  options={priorityOptions.filter((o) => o.value !== "all") as { value: string; label: string }[]}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.assignedTo", "Assigned To")}</label>
                <ToolbarSelect
                  value={selected.assignedTo}
                  onChange={(v) => updateSelected({ assignedTo: v })}
                  options={teamMembers.map((m) => ({ label: m, value: m }))}
                  className="w-full"
                />
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.comments", "Comments")}</p>
              <div className="flex flex-col gap-3">
                {selectedComments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-ink/10 bg-white/70 p-3 text-sm shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]"
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-medium text-ink dark:text-ink-dark">{c.author}</span>
                      <div className="flex items-center gap-2">
                        <StatusPill status={c.isInternalNote ? "neutral" : "info"} className="text-[10px]">
                          {c.isInternalNote ? t("campaigns.customerSupport.drawer.internalNote", "Internal Note") : t("campaigns.customerSupport.drawer.draftedReply", "Drafted Reply")}
                        </StatusPill>
                        <span className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{fmtRelative(c.createdAt)}</span>
                      </div>
                    </div>
                    <p className="text-ink-muted dark:text-ink-dark-muted">{c.content}</p>
                    {!c.isInternalNote && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          onClick={() => handleCopy(c.id, c.content)}
                          className="flex items-center gap-1.5 rounded-lg bg-ink/5 px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink dark:bg-white/10 dark:text-ink-dark-muted dark:hover:text-ink-dark"
                        >
                          {copiedId === c.id ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === c.id ? t("campaigns.customerSupport.drawer.copied", "Copied") : t("campaigns.customerSupport.drawer.copy", "Copy")}
                        </button>
                        <span className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.copyHint", "Copy to send via email/WhatsApp")}</span>
                      </div>
                    )}
                  </div>
                ))}
                {selectedComments.length === 0 && (
                  <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.noComments", "No comments yet.")}</p>
                )}
              </div>

              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-ink/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                <textarea
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder={t("campaigns.customerSupport.drawer.commentPlaceholder", "Add an internal note or draft a client reply…")}
                  rows={3}
                  className="w-full resize-none rounded-lg bg-base px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
                />
                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                    <input
                      type="checkbox"
                      checked={commentIsReply}
                      onChange={(e) => setCommentIsReply(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#334155]"
                    />
                    {t("campaigns.customerSupport.drawer.draftedClientReplyLabel", "Drafted client reply (not an internal note)")}
                  </label>
                  <SlateButton onClick={submitComment} disabled={!commentDraft.trim()} className="px-3 py-1.5 text-xs">
                    {t("campaigns.customerSupport.drawer.addComment", "Add Comment")}
                  </SlateButton>
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* New Ticket modal */}
      <Modal
        open={newOpen}
        onClose={() => {
          setNewOpen(false);
          resetNewForm();
        }}
        title={t("campaigns.customerSupport.modal.newTicketTitle", "New Ticket")}
        subtitle={t("campaigns.customerSupport.modal.support", "Support")}
        width="max-h-[85vh] max-w-lg"
        footer={
          <>
            <button
              onClick={() => {
                setNewOpen(false);
                resetNewForm();
              }}
              className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <SlateButton onClick={handleCreate} disabled={!nfSubject.trim() || !nfDescription.trim() || !nfReportedBy.trim()}>
              {t("campaigns.customerSupport.modal.createTicket", "Create Ticket")}
            </SlateButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.subject", "Subject")}</label>
            <input
              value={nfSubject}
              onChange={(e) => setNfSubject(e.target.value)}
              placeholder={t("campaigns.customerSupport.modal.subjectPlaceholder", "e.g. Campaign didn't dial full contact list")}
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.description", "Description")}</label>
            <textarea
              value={nfDescription}
              onChange={(e) => setNfDescription(e.target.value)}
              rows={4}
              placeholder={t("campaigns.customerSupport.modal.descriptionPlaceholder", "What the client reported, in their words if possible")}
              className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.modal.reportedBy", "Reported By")}</label>
            <input
              value={nfReportedBy}
              onChange={(e) => setNfReportedBy(e.target.value)}
              placeholder={t("campaigns.customerSupport.modal.reportedByPlaceholder", "Client contact name / email")}
              className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.client", "Client")}</label>
              <ToolbarSelect value={nfClient} onChange={setNfClient} options={clients.map((c) => ({ label: c, value: c }))} className="w-full" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.category", "Category")}</label>
              <ToolbarSelect
                value={nfCategory}
                onChange={(v) => setNfCategory(v as TicketCategory)}
                options={categoryOptions}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.table.priority", "Priority")}</label>
              <ToolbarSelect
                value={nfPriority}
                onChange={(v) => setNfPriority(v as TicketPriority)}
                options={priorityOptions.filter((o) => o.value !== "all") as { value: string; label: string }[]}
                className="w-full"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.modal.linkOptional", "Link to a Call or Agent (optional)")}</label>
            <div className="flex gap-2">
              <ToolbarSelect
                value={nfRelatedType}
                onChange={(v) => {
                  setNfRelatedType(v as "none" | "call" | "agent");
                  setNfRelatedId("");
                }}
                options={[
                  { label: t("campaigns.customerSupport.modal.relatedNone", "None"), value: "none" },
                  { label: t("campaigns.customerSupport.modal.relatedCall", "Call"), value: "call" },
                  { label: t("campaigns.customerSupport.modal.relatedAgent", "Agent"), value: "agent" },
                ]}
              />
              {nfRelatedType === "call" && (
                <ToolbarSelect
                  value={nfRelatedId}
                  onChange={setNfRelatedId}
                  options={[
                    { label: t("campaigns.customerSupport.modal.selectCall", "Select a call…"), value: "" },
                    ...calls.slice(0, 20).map((c) => ({ label: `${c.contactName} · ${fmtDateTime(c.timestamp)}`, value: c.id })),
                  ]}
                  className="flex-1"
                />
              )}
              {nfRelatedType === "agent" && (
                <ToolbarSelect
                  value={nfRelatedId}
                  onChange={setNfRelatedId}
                  options={[{ label: t("campaigns.customerSupport.modal.selectAgent", "Select an agent…"), value: "" }, ...agents.map((a) => ({ label: a.name, value: a.id }))]}
                  className="flex-1"
                />
              )}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
