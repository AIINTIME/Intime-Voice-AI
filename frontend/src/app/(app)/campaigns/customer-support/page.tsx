"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare, Paperclip, Plus } from "lucide-react";
import { SupportPageHeader, ToolbarRow, ContentRegion, SlateButton, CategoryChip } from "@/features/support/components/support-shell";
import { ToolbarSelect, ToolbarSearch } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { PageLoader } from "@/components/ui/loader";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { userProfile } from "@/features/settings/data/settings";
import { NewTicketModal, type RelatedOption } from "@/features/support/components/new-ticket-modal";
import { TicketDetailView } from "@/features/support/components/ticket-detail";
import { useT } from "@/lib/i18n/language-provider";
import { listCalls } from "@/features/calls/api/calls";
import { listAgents } from "@/features/agent-studio/api/agents";
import { getTicket, listTickets, type TicketDetail, type TicketListResponse } from "@/features/support/api/support";
import { categoryLabel, priorityLabel, priorityTone, statusLabel, statusTone } from "@/features/support/data/support";

function fmtRelative(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

const SEEN_KEY = "support-seen-v1";
interface SeenStore {
  baseline: string; // first time this browser opened the page: older updates aren't "new"
  seen: Record<string, string>; // ticket id -> updatedAt last opened
}

function readSeen(): SeenStore {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    if (raw) return JSON.parse(raw) as SeenStore;
  } catch {
    /* private mode etc. — fall through to a fresh store */
  }
  return { baseline: new Date().toISOString(), seen: {} };
}

function writeSeen(store: SeenStore) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(store));
  } catch {
    /* not critical */
  }
}

export default function CustomerSupportPage() {
  const t = useT();
  const actor = userProfile.name;

  const [data, setData] = useState<TicketListResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0); // bump to refetch the list

  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [callOptions, setCallOptions] = useState<RelatedOption[]>([]);
  const [agentOptions, setAgentOptions] = useState<RelatedOption[]>([]);
  const [seen, setSeen] = useState<SeenStore>(() => (typeof window === "undefined" ? { baseline: "", seen: {} } : readSeen()));

  // Search is sent to the server; wait for a pause in typing so each keystroke isn't a request.
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    listTickets({ status: statusFilter, priority: priorityFilter, client: clientFilter, assignee: assigneeFilter, q: debouncedSearch })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoadError(null);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(extractErrorDetail(e) ?? "Couldn't load tickets.");
      });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, priorityFilter, clientFilter, assigneeFilter, debouncedSearch, version]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    getTicket(selectedId)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setDetailError(null);
      })
      .catch((e) => {
        if (!cancelled) setDetailError(extractErrorDetail(e) ?? "Couldn't open that ticket.");
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const markSeen = (id: string, updatedAt: string) => {
    setSeen((prev) => {
      const next = { ...prev, seen: { ...prev.seen, [id]: updatedAt } };
      writeSeen(next);
      return next;
    });
  };

  const openTicket = (id: string, updatedAt: string) => {
    setDetail(null);
    setDetailError(null);
    setSelectedId(id);
    markSeen(id, updatedAt);
  };

  const closeDrawer = () => {
    setSelectedId(null);
    setDetail(null);
  };

  const onDetailChanged = (updated: TicketDetail) => {
    setDetail(updated);
    markSeen(updated.id, updated.updatedAt);
    setVersion((v) => v + 1);
  };

  const openNew = () => {
    setNewOpen(true);
    // Real calls and agents for the "link to" picker (loaded when the form is first opened).
    if (callOptions.length === 0) {
      listCalls({ limit: 30, sort: "desc" })
        .then((res) =>
          setCallOptions(
            res.calls.map((c) => ({ value: c.id, label: `${c.contactName ?? c.agentName ?? "Call"} · ${new Date(c.startedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}` }))
          )
        )
        .catch(() => {});
    }
    if (agentOptions.length === 0) {
      listAgents({ pageSize: 100 })
        .then((res) => setAgentOptions(res.agents.map((a) => ({ value: a.id, label: a.name }))))
        .catch(() => {});
    }
  };

  const handleCreated = (ticket: TicketDetail, attachmentError: string | null) => {
    setNewOpen(false);
    setNotice(
      attachmentError
        ? `${t("campaigns.customerSupport.notice.createdNoFiles", "Ticket created, but the attachments weren't saved")}: ${attachmentError}`
        : `${t("campaigns.customerSupport.notice.created", "Ticket created")}: #${ticket.number}`
    );
    setVersion((v) => v + 1);
    setDetail(ticket);
    setSelectedId(ticket.id);
    markSeen(ticket.id, ticket.updatedAt);
  };

  const isUnread = (id: string, updatedAt: string) => updatedAt > (seen.seen[id] ?? seen.baseline);

  const statusOptions = [
    { value: "all", label: t("campaigns.customerSupport.status.all", "All statuses") },
    { value: "open", label: t("campaigns.customerSupport.status.open", "Open") },
    { value: "in-progress", label: t("campaigns.customerSupport.status.inProgress", "In Progress") },
    { value: "waiting-on-client", label: t("campaigns.customerSupport.status.waitingOnClient", "Waiting on Client") },
    { value: "resolved", label: t("campaigns.customerSupport.status.resolved", "Resolved") },
    { value: "closed", label: t("campaigns.customerSupport.status.closed", "Closed") },
  ];
  const priorityOptions = [
    { value: "all", label: t("campaigns.customerSupport.priority.all", "All priorities") },
    { value: "urgent", label: t("campaigns.customerSupport.priority.urgent", "Urgent") },
    { value: "high", label: t("campaigns.customerSupport.priority.high", "High") },
    { value: "medium", label: t("campaigns.customerSupport.priority.medium", "Medium") },
    { value: "low", label: t("campaigns.customerSupport.priority.low", "Low") },
  ];

  const stats = data?.stats;
  const tickets = data?.tickets ?? [];
  const clients = data?.clients ?? [];
  const assignees = data?.assignees ?? [];
  const filtersActive = statusFilter !== "all" || priorityFilter !== "all" || clientFilter !== "all" || assigneeFilter !== "all" || !!debouncedSearch;

  return (
    <>
      <SupportPageHeader
        title={t("campaigns.customerSupport.title", "Customer Support")}
        stats={[
          { label: t("campaigns.customerSupport.stats.openTickets", "Open Tickets"), value: stats ? String(stats.openTickets) : "—" },
          {
            label: t("campaigns.customerSupport.stats.urgentOverdue", "Urgent/Overdue"),
            value: stats ? String(stats.urgentOverdue) : "—",
            tone: stats && stats.urgentOverdue > 0 ? "danger" : "default",
          },
          { label: t("campaigns.customerSupport.stats.resolvedThisWeek", "Resolved This Week"), value: stats ? String(stats.resolvedThisWeek) : "—" },
          {
            label: t("campaigns.customerSupport.stats.avgResolutionTime", "Avg Resolution Time"),
            value: stats?.avgResolutionHours != null ? `${Math.round(stats.avgResolutionHours)}h` : "—",
          },
        ]}
      />

      <ToolbarRow>
        <ToolbarSelect value={statusFilter} onChange={setStatusFilter} options={statusOptions} />
        <ToolbarSelect value={priorityFilter} onChange={setPriorityFilter} options={priorityOptions} />
        <ToolbarSelect
          value={clientFilter}
          onChange={setClientFilter}
          options={[{ label: t("campaigns.customerSupport.filters.allClients", "All Clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <ToolbarSelect
          value={assigneeFilter}
          onChange={setAssigneeFilter}
          options={[{ label: t("campaigns.customerSupport.filters.allAssignees", "All Assignees"), value: "all" }, ...assignees.map((m) => ({ label: m, value: m }))]}
        />
        <ToolbarSearch value={search} onChange={setSearch} placeholder={t("campaigns.customerSupport.searchPlaceholder", "Search subject or #number…")} />
        <div className="ml-auto">
          <SlateButton onClick={openNew}>
            <Plus size={15} /> {t("campaigns.customerSupport.newTicket", "New Ticket")}
          </SlateButton>
        </div>
      </ToolbarRow>

      {notice && (
        <div role="status" className="flex shrink-0 items-center justify-between gap-3 border-b border-ink/10 bg-accent-blue-500/10 px-6 py-2 text-sm text-ink dark:border-white/10 dark:text-ink-dark">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold text-accent-blue-600 hover:underline dark:text-accent-blue-400">
            {t("common.dismiss", "Dismiss")}
          </button>
        </div>
      )}

      <ContentRegion className="px-6 py-4">
        {loadError && (
          <p role="alert" className="mb-3 rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-sm text-status-danger-text dark:text-status-danger">
            {loadError}
          </p>
        )}
        {!data && !loadError && <PageLoader label={t("common.loading", "Loading…")} />}

        {data && (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[24%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
              <col className="w-[13%]" />
              <col className="w-[9%]" />
              <col className="w-[10%]" />
              <col className="w-[13%]" />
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
              {tickets.map((row) => {
                const unread = isUnread(row.id, row.updatedAt);
                return (
                  <tr
                    key={row.id}
                    onClick={() => openTicket(row.id, row.updatedAt)}
                    className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-ink/[0.03] dark:border-white/10 dark:hover:bg-white/5"
                  >
                    <td className="px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={row.subject}>
                      <div className="flex items-center gap-2">
                        {unread && <span aria-label={t("campaigns.customerSupport.table.updated", "Updated")} className="h-2 w-2 shrink-0 rounded-full bg-accent-blue-500" />}
                        <span className="truncate">
                          <span className="mr-1.5 text-xs font-normal text-ink-muted dark:text-ink-dark-muted">#{row.number}</span>
                          {row.subject}
                        </span>
                        {row.commentCount > 0 && (
                          <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted dark:text-ink-dark-muted">
                            <MessageSquare size={11} />
                            {row.commentCount}
                          </span>
                        )}
                        {row.attachmentCount > 0 && (
                          <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted dark:text-ink-dark-muted">
                            <Paperclip size={11} />
                            {row.attachmentCount}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{row.client ?? "—"}</td>
                    <td className="px-3 py-2.5">
                      <CategoryChip>{categoryLabel[row.category]}</CategoryChip>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={priorityTone[row.priority]}>{priorityLabel[row.priority]}</StatusPill>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={statusTone[row.status]}>{statusLabel[row.status]}</StatusPill>
                    </td>
                    <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{row.assignedTo ?? "—"}</td>
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      {row.relatedCallId ? (
                        <Link href={`/calls?call=${row.relatedCallId}`} className="truncate text-xs font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400">
                          {t("campaigns.customerSupport.table.callLink", "Call ↗")}
                        </Link>
                      ) : row.relatedAgentId ? (
                        <Link href={`/agent-studio/agents/${row.relatedAgentId}`} className="truncate text-xs font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400">
                          {t("campaigns.customerSupport.table.agentLink", "Agent ↗")}
                        </Link>
                      ) : (
                        <span className="text-ink-muted dark:text-ink-dark-muted">—</span>
                      )}
                    </td>
                    <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtRelative(row.updatedAt)}</td>
                  </tr>
                );
              })}
              {tickets.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                    {filtersActive
                      ? t("campaigns.customerSupport.table.empty", "No tickets match this filter.")
                      : t("campaigns.customerSupport.table.emptyAll", "No tickets yet. Click New Ticket to log the first one.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </ContentRegion>

      <Drawer
        open={!!selectedId}
        onClose={closeDrawer}
        title={detail?.subject ?? ""}
        subtitle={detail ? `${detail.client ?? "—"} · ${t("campaigns.customerSupport.drawer.reportedBy", "Reported by")} ${detail.reportedBy || "—"}` : ""}
        width="w-[560px]"
      >
        {detailError && (
          <p role="alert" className="m-6 rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-3 py-2 text-sm text-status-danger-text dark:text-status-danger">
            {detailError}
          </p>
        )}
        {selectedId && !detail && !detailError && <PageLoader label={t("common.loading", "Loading…")} />}
        {detail && detail.id === selectedId && <TicketDetailView key={detail.id} ticket={detail} assignees={assignees} actor={actor} onChange={onDetailChanged} />}
      </Drawer>

      {newOpen && <NewTicketModal clients={clients} calls={callOptions} agents={agentOptions} actor={actor} onClose={() => setNewOpen(false)} onCreated={handleCreated} />}
    </>
  );
}
