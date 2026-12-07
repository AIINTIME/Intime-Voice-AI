"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Calendar, Eye, EyeClosed, Headset, MessageSquare, Plus, Search } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { FilterSelect } from "@/components/ui/filter-select";
import { headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useAuth } from "@/lib/auth/auth-context";
import { EditOnly } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { NewTicketDrawer, type RelatedOption } from "@/features/support/components/new-ticket-drawer";
import { TicketDrawer } from "@/features/support/components/ticket-detail";
import { InProgressCard, PriorityCard, ResolvedCard, TotalCard } from "@/features/support/components/ticket-kpis";
import { TicketCategoryPill, TicketPriorityPill, TicketStatusPill } from "@/features/support/components/ticket-pills";
import { listCalls } from "@/features/calls/api/calls";
import { listAgents } from "@/features/agent-studio/api/agents";
import { formatWhen, getTicket, isoDay, listTickets, ticketCode, type TicketDetail, type TicketListResponse, type TicketSummary } from "@/features/support/api/support";
import { categoryLabel, priorityLabel, statusLabel, type TicketCategory, type TicketPriority, type TicketStatus } from "@mock/support/support";

const STATUSES: TicketStatus[] = ["open", "in-progress", "waiting-on-client", "resolved", "closed"];
const PRIORITIES: TicketPriority[] = ["urgent", "high", "medium", "low"];
const CATEGORIES: TicketCategory[] = ["bug", "billing", "feature-request", "agent-quality", "general"];

const NO_DATE = "Select Date";
/** Space the layout keeps under the list box: the card padding, the page padding and the shell edge. Any more than this shows as an extra gap under the card, any less makes the page scroll. */
const BOTTOM_GAP = 40;
const MIN_LIST_HEIGHT = 220;
/** The support team answers while this page is open, so the list is read again this often. */
const REFRESH_MS = 60_000;
/** The most the server returns for one list call. The filters, the search and the cards work on these tickets in the browser. */
const LIST_LIMIT = 500;

const TH = "px-3 py-3.5 text-[13.5px] font-bold text-ink";

/** Phone only: shorter, tighter filter buttons so two fit side by side. The desktop look is untouched. */
const MOBILE_FILTER = "max-sm:!h-9 max-sm:gap-1.5 max-sm:!pl-3 max-sm:!pr-2.5 max-sm:!text-[13px]";
/** Phone only: the list opens wider than its half-width button, so labels like "Waiting on client" are not cut. */
const MOBILE_MENU = "max-sm:[&_ul]:!w-[210px] max-sm:[&_ul]:!max-w-[calc(100vw-48px)]";
/** The left button of a pair opens its list from the left edge, the right one from the right edge, so neither leaves the screen. */
const MOBILE_MENU_LEFT = `${MOBILE_MENU} max-sm:[&_ul]:!left-0 max-sm:[&_ul]:!right-auto`;

/** Column widths shared by the header table and the row table. */
function ColGroup() {
  return (
    <colgroup>
      <col className="w-[6%]" />
      <col className="w-[11%]" />
      <col className="w-[20%]" />
      <col className="w-[15%]" />
      <col className="w-[13%]" />
      <col className="w-[10%]" />
      <col className="w-[14%]" />
      <col className="w-[11%]" />
    </colgroup>
  );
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

/** Support Tickets. Your team raises tickets here and follows them with the Hi and Hello support team, who answer from the Super Admin app. */
export default function CustomerSupportPage() {
  const t = useT();
  const actor = useAuth().user?.name ?? "";

  // null until the first answer arrives.
  const [data, setData] = useState<TicketListResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [client, setClient] = useState("all");
  const [sort, setSort] = useState<"latest" | "oldest">("latest");
  // Off until the user picks a date: the button reads "Select Date" and the list is not filtered by day.
  const [range, setRange] = useState<string>(NO_DATE);
  const [days, setDays] = useState<{ start: Date; end: Date } | null>(null);

  const [viewId, setViewId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  // Changes at each opening, so the form starts empty while the panel stays mounted long enough to slide out.
  const [newKey, setNewKey] = useState(0);
  const [callOptions, setCallOptions] = useState<RelatedOption[]>([]);
  const [agentOptions, setAgentOptions] = useState<RelatedOption[]>([]);
  const [seen, setSeen] = useState<SeenStore>(() => (typeof window === "undefined" ? { baseline: "", seen: {} } : readSeen()));

  // The row box is as tall as the window allows, so at full screen the whole table shows without scrolling the page,
  // and the rows scroll inside it. On a short window it keeps a minimum height and the page scrolls instead.
  const listRef = useRef<HTMLDivElement>(null);
  const [listHeight, setListHeight] = useState(340);
  useEffect(() => {
    const fit = () => {
      const el = listRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setListHeight(Math.max(MIN_LIST_HEIGHT, Math.floor(window.innerHeight - top - BOTTOM_GAP)));
    };
    // The observer reports once when it starts and again whenever the layout above the list changes size.
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  // The tickets. The first read shows its error; a later silent reload keeps what is on screen if it fails.
  useEffect(() => {
    let cancelled = false;
    const run = (silent: boolean) =>
      listTickets({ limit: LIST_LIMIT })
        .then((res) => {
          if (cancelled) return;
          setData(res);
          setLoadError(null);
        })
        .catch((e) => {
          if (!cancelled && !silent) setLoadError(extractErrorDetail(e) ?? t("support.tickets.loadFailed", "The tickets could not be loaded"));
        });
    void run(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void run(true);
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // `t` only changes with the language, and a language change must not reload the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  const tickets = useMemo(() => data?.tickets ?? [], [data]);
  const clients = data?.clients ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    const rows = tickets.filter((x) => {
      if (status !== "all" && x.status !== status) return false;
      if (priority !== "all" && x.priority !== priority) return false;
      if (category !== "all" && x.category !== category) return false;
      if (client !== "all" && x.client !== client) return false;
      if (days) {
        const day = isoDay(new Date(x.createdAt));
        if (day < isoDay(days.start) || day > isoDay(days.end)) return false;
      }
      return !q || [ticketCode(x.number), String(x.number), x.subject, x.client ?? "", x.assignedTo ?? "", categoryLabel[x.category] ?? x.category].some((v) => v.toLowerCase().includes(q));
    });
    const when = (x: TicketSummary) => Date.parse(x.createdAt) || 0;
    return [...rows].sort((a, b) => (sort === "latest" ? when(b) - when(a) : when(a) - when(b)));
  }, [tickets, query, status, priority, category, client, days, sort]);

  const markSeen = (id: string, updatedAt: string) => {
    setSeen((prev) => {
      const next = { ...prev, seen: { ...prev.seen, [id]: updatedAt } };
      writeSeen(next);
      return next;
    });
  };
  const isUnread = (id: string, updatedAt: string) => updatedAt > (seen.seen[id] ?? seen.baseline);

  // Opening a ticket reads it fresh. A late answer for a ticket that is no longer open is dropped.
  const openId = useRef<string | null>(null);
  const openTicket = useCallback((id: string, updatedAt?: string) => {
    openId.current = id;
    setViewId(id);
    setDetail(null);
    setDetailError(null);
    if (updatedAt) markSeen(id, updatedAt);
    getTicket(id)
      .then((d) => {
        if (openId.current !== id) return;
        setDetail(d);
        markSeen(d.id, d.updatedAt);
      })
      .catch((e) => {
        if (openId.current === id) setDetailError(extractErrorDetail(e) ?? t("support.tickets.openFailed", "The ticket could not be loaded"));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A ticket was deleted from its panel: close the panel, drop the line at once, then read the list again. */
  const onTicketDeleted = (id: string) => {
    const gone = data?.tickets.find((x) => x.id === id);
    openId.current = null;
    setViewId(null);
    setDetail(null);
    setData((cur) => (cur ? { ...cur, tickets: cur.tickets.filter((x) => x.id !== id) } : cur));
    setNotice(`${t("support.tickets.deleted", "Ticket deleted")}${gone ? `: #${ticketCode(gone.number)}` : ""}`);
    setReloadKey((k) => k + 1);
  };

  const closeTicket = () => {
    openId.current = null;
    setViewId(null);
    setDetail(null);
  };

  /** Shows the answer of a save in the panel and in the list line, then reads the list again for the filters and counts. */
  const onDetailChanged = (d: TicketDetail) => {
    setDetail(d);
    markSeen(d.id, d.updatedAt);
    setData((cur) =>
      cur
        ? {
            ...cur,
            tickets: cur.tickets.map((x) =>
              x.id === d.id
                ? { ...x, status: d.status, priority: d.priority, category: d.category, assignedTo: d.assignedTo, updatedAt: d.updatedAt, commentCount: d.commentCount, attachmentCount: d.attachmentCount }
                : x
            ),
          }
        : cur
    );
    setReloadKey((k) => k + 1);
  };

  const openNew = () => {
    setNewKey((k) => k + 1);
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
        : `${t("campaigns.customerSupport.notice.created", "Ticket created")}: #${ticketCode(ticket.number)}`
    );
    setReloadKey((k) => k + 1);
    openId.current = ticket.id;
    setViewId(ticket.id);
    setDetail(ticket);
    setDetailError(null);
    markSeen(ticket.id, ticket.updatedAt);
  };

  const filterTone = "border-[#BFD9CA] bg-white text-ink";
  const loading = data === null && !loadError;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("support.tickets.title", "Support Tickets")}
        subtitle={t("support.tickets.subtitle", "Raise, track, and follow up your support tickets with the Hi and Hello support team.")}
        icon={<Headset size={22} strokeWidth={2} />}
        actions={
          <EditOnly sub="customer_support.main">
            <button type="button" onClick={openNew} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
              <Plus size={16} /> {t("campaigns.customerSupport.newTicket", "New Ticket")}
            </button>
          </EditOnly>
        }
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4 max-sm:px-3">
        <div className="flex flex-col gap-4">
          {notice && (
            <div role="status" className="flex items-center justify-between gap-3 rounded-2xl bg-[#DFF4E8] px-4 py-2.5 text-[13.5px] font-medium text-[#1B7A47]">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline-offset-2 hover:underline">
                {t("common.dismiss", "Dismiss")}
              </button>
            </div>
          )}

          {/* Headline numbers */}
          <div className="flex flex-wrap gap-4 max-sm:gap-3">
            <TotalCard tickets={tickets} />
            <PriorityCard tickets={tickets} />
            <InProgressCard tickets={tickets} />
            <ResolvedCard tickets={tickets} />
          </div>

          {/* List */}
          <section aria-label={t("support.tickets.list", "Tickets")} className="min-w-0 rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
            {/* Phone: search on its own row, then Status | Priority, Category | Sort, Client, and the date on the last row (order-N sets that order; the desktop order is the code order). */}
            {/* Phone: this block is pinned to the top of the scroll area (sticky, opaque, above the cards), so only the ticket cards move. Its dropdowns open over the cards. */}
            <div className="flex flex-wrap items-center gap-3 px-5 py-4 max-sm:sticky max-sm:top-0 max-sm:z-20 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2 max-sm:rounded-t-[22px] max-sm:border-b max-sm:border-[#E3EDE7] max-sm:bg-white max-sm:px-3 max-sm:py-3">
              <label className="flex h-11 min-w-[200px] flex-1 items-center max-sm:order-1 max-sm:col-span-2 max-sm:h-10 max-sm:min-w-0 gap-2.5 rounded-xl border border-[#BFD9CA] bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]">
                <Search size={17} aria-hidden="true" className="shrink-0" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label={t("support.tickets.search", "Search tickets")}
                  placeholder={t("support.tickets.searchPlaceholder", "Search tickets...")}
                  className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
                />
              </label>
              <FilterSelect
                label={t("support.tickets.status", "Status")}
                value={status}
                onChange={setStatus}
                options={[{ value: "all", label: t("support.tickets.statusAll", "Status: All") }, ...STATUSES.map((s) => ({ value: s, label: statusLabel[s] }))]}
                fixedWidth="max-sm:w-full sm:w-[160px]" rootClassName={cn("max-sm:order-2 max-sm:min-w-0", MOBILE_MENU_LEFT)} className={MOBILE_FILTER}
                toneClass={filterTone}
              />
              <FilterSelect
                label={t("support.tickets.priority", "Priority")}
                value={priority}
                onChange={setPriority}
                options={[{ value: "all", label: t("support.tickets.priorityAll", "Priority: All") }, ...PRIORITIES.map((p) => ({ value: p, label: priorityLabel[p] }))]}
                fixedWidth="max-sm:w-full sm:w-[160px]" rootClassName={cn("max-sm:order-3 max-sm:min-w-0", MOBILE_MENU)} className={MOBILE_FILTER}
                toneClass={filterTone}
              />
              <FilterSelect
                label={t("support.tickets.category", "Category")}
                value={category}
                onChange={setCategory}
                options={[{ value: "all", label: t("support.tickets.categoryAll", "Category: All") }, ...CATEGORIES.map((c) => ({ value: c, label: categoryLabel[c] }))]}
                fixedWidth="max-sm:w-full sm:w-[190px]" rootClassName={cn("max-sm:order-4 max-sm:min-w-0", MOBILE_MENU_LEFT)} className={MOBILE_FILTER}
                toneClass={filterTone}
              />
              {clients.length > 0 && (
                <FilterSelect
                  label={t("support.tickets.client", "Client")}
                  value={client}
                  onChange={setClient}
                  options={[{ value: "all", label: t("support.tickets.clientAll", "Client: All") }, ...clients.map((c) => ({ value: c, label: c }))]}
                  fixedWidth="max-sm:w-full sm:w-[170px]" rootClassName={cn("max-sm:order-6 max-sm:col-span-2 max-sm:min-w-0", MOBILE_MENU_LEFT)} className={MOBILE_FILTER}
                  toneClass={filterTone}
                />
              )}
              <FilterSelect
                label={t("support.tickets.sort", "Sort by date")}
                value={sort}
                onChange={(v) => setSort(v as "latest" | "oldest")}
                options={[
                  { value: "latest", label: t("support.tickets.sort.latest", "Latest to Oldest") },
                  { value: "oldest", label: t("support.tickets.sort.oldest", "Oldest to Latest") },
                ]}
                icon={<ArrowUpDown size={16} className="text-[#1E9E5A] max-sm:hidden" aria-hidden="true" />}
                fixedWidth="max-sm:w-full sm:w-[205px]" rootClassName={cn("max-sm:order-5 max-sm:min-w-0", MOBILE_MENU)} className={MOBILE_FILTER}
                toneClass={filterTone}
              />
              <div className="max-sm:order-7 max-sm:col-span-2 max-sm:[&>div>div]:flex-1 max-sm:[&>div]:w-full">
              <DateRangePicker
                label={t("support.tickets.range", "Date range")}
                value={range}
                onChange={setRange}
                onRange={setDays}
                defaultValue={NO_DATE}
                className="!border-[#BFD9CA] max-sm:!h-9 max-sm:!w-full max-sm:!min-w-0 max-sm:!text-[13px]"
                clearClassName="h-11 w-11 max-sm:!h-9 max-sm:!w-9"
                icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />}
              />
              </div>
            </div>

            {/* The header sits above the scroll area, so the scrollbar starts just below it. Its own invisible scrollbar keeps the columns lined up with the rows. */}
            <div className="px-4 pb-4 max-sm:px-3">
              <div style={{ scrollbarColor: "transparent transparent" }} className="scrollbar-visible overflow-y-scroll overflow-x-hidden rounded-xl bg-[#F1F6F3] pr-2 max-md:hidden [&::-webkit-scrollbar-thumb]:bg-transparent [&::-webkit-scrollbar-track]:bg-transparent">
                <table className="w-full table-fixed border-collapse text-[13.5px]">
                  <ColGroup />
                  <thead>
                    <tr className="text-left">
                      <th scope="col" className={cn(TH, "pl-4")}>{t("support.tickets.col.serial", "S.No")}</th>
                      <th scope="col" className={TH}>{t("support.tickets.col.id", "Ticket ID")}</th>
                      <th scope="col" className={TH}>{t("support.tickets.col.subject", "Subject")}</th>
                      <th scope="col" className={TH}>{t("support.tickets.category", "Category")}</th>
                      <th scope="col" className={TH}>{t("support.tickets.status", "Status")}</th>
                      <th scope="col" className={TH}>{t("support.tickets.priority", "Priority")}</th>
                      <th scope="col" className={TH}>{t("support.tickets.col.created", "Created")}</th>
                      <th scope="col" className={cn(TH, "px-3 text-center")}>{t("support.tickets.col.action", "Action")}</th>
                    </tr>
                  </thead>
                </table>
              </div>
              <div ref={listRef} style={{ height: listHeight }} className="scrollbar-visible overflow-x-hidden overflow-y-scroll overscroll-contain pr-2 max-md:!h-auto max-md:overflow-visible max-md:pr-0">
                <ul className="flex list-none flex-col gap-2.5 md:hidden">
                  {filtered.map((x) => {
                    const unread = isUnread(x.id, x.updatedAt);
                    return (
                      <li key={x.id}>
                        {/* Phone card: the top part opens the ticket, and so does the View button at the bottom right. */}
                        <div className="flex w-full min-w-0 flex-col gap-2.5 rounded-xl border border-[#E3EDE7] bg-white p-3 shadow-[0_1px_2px_rgba(41,123,85,0.06)]">
                          <button
                            type="button"
                            onClick={() => openTicket(x.id, x.updatedAt)}
                            aria-label={`${t("support.tickets.view", "View")} ${ticketCode(x.number)}`}
                            className="flex w-full min-w-0 flex-col gap-1.5 text-left"
                          >
                            <span className="flex items-center gap-2">
                              <span className="rounded-lg bg-[#DFF4E8] px-2 py-0.5 text-[12px] font-bold text-[#1B7A47]">#{ticketCode(x.number)}</span>
                              {unread && <span aria-label={t("campaigns.customerSupport.table.updated", "Updated")} className="h-2 w-2 shrink-0 rounded-full bg-[#1E9E5A]" />}
                              {x.commentCount > 0 && (
                                <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted">
                                  <MessageSquare size={11} aria-hidden="true" />
                                  {x.commentCount}
                                </span>
                              )}
                              <span className="ml-auto text-right text-[11.5px] leading-tight text-ink-muted">{formatWhen(x.createdAt)}</span>
                            </span>
                            <span className="break-words text-[14px] font-semibold leading-snug text-ink">{x.subject}</span>
                          </button>
                          <div className="flex items-end justify-between gap-2">
                            <span className="flex min-w-0 flex-wrap gap-1.5 [&>*]:!px-2.5 [&>*]:!py-0.5 [&>*]:!text-[11.5px]">
                              <TicketStatusPill status={x.status} />
                              <TicketPriorityPill priority={x.priority} />
                              <TicketCategoryPill category={x.category} />
                            </span>
                            <button
                              type="button"
                              onClick={() => openTicket(x.id, x.updatedAt)}
                              aria-label={`${t("support.tickets.view", "View")} ${ticketCode(x.number)}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-accent-violet-500/25 bg-white/60 px-3 text-[12.5px] font-semibold text-[#345746] transition-colors active:bg-[#F4FAF7]"
                            >
                              <Eye size={14} aria-hidden="true" />
                              {t("support.tickets.view", "View")}
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <table className="hidden w-full table-fixed border-collapse text-[13.5px] md:table">
                  <ColGroup />
                  <tbody>
                    {filtered.map((x, i) => {
                      const unread = isUnread(x.id, x.updatedAt);
                      return (
                        <tr key={x.id} className="border-b border-[#EDF3EF] text-ink transition-colors last:border-b-0 hover:bg-[#F4FAF7]">
                          <td className="whitespace-nowrap py-3.5 pl-4 pr-3 font-medium text-ink-muted">{i + 1}</td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <span className="rounded-lg bg-[#DFF4E8] px-2.5 py-1 text-[12.5px] font-bold text-[#1B7A47]">#{ticketCode(x.number)}</span>
                          </td>
                          <td className="px-3 py-3.5">
                            <div className="flex items-center gap-2">
                              {unread && <span aria-label={t("campaigns.customerSupport.table.updated", "Updated")} title={t("campaigns.customerSupport.table.updated", "Updated")} className="h-2 w-2 shrink-0 rounded-full bg-[#1E9E5A]" />}
                              <span className="block min-w-0 truncate" title={x.subject}>{x.subject}</span>
                              {x.commentCount > 0 && (
                                <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted">
                                  <MessageSquare size={11} aria-hidden="true" />
                                  {x.commentCount}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3.5"><TicketCategoryPill category={x.category} /></td>
                          <td className="px-3 py-3.5"><TicketStatusPill status={x.status} /></td>
                          <td className="px-3 py-3.5"><TicketPriorityPill priority={x.priority} /></td>
                          <td className="px-3 py-3.5 text-ink-muted"><span className="block truncate" title={formatWhen(x.createdAt)}>{formatWhen(x.createdAt)}</span></td>
                          <td className="px-3 py-2.5 text-center">
                            {/* The eye stays closed until the pointer or keyboard focus reaches it. */}
                            <button
                              type="button"
                              onClick={() => openTicket(x.id, x.updatedAt)}
                              aria-label={`${t("support.tickets.view", "View")} ${ticketCode(x.number)}`}
                              className="group inline-flex h-10 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
                            >
                              <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                                <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0" />
                                <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                              </span>
                              {t("support.tickets.view", "View")}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {loading && <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink-muted">{t("support.tickets.loadingList", "Loading tickets...")}</p>}
                {loadError && (
                  <div className="px-4 py-12 text-center">
                    <p role="alert" className="text-[14px] font-semibold text-[#B42318]">{loadError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setLoadError(null);
                        setReloadKey((k) => k + 1);
                      }}
                      className="mt-3 h-10 rounded-xl border border-ink/15 bg-white px-4 text-[13.5px] font-semibold text-ink"
                    >
                      {t("support.tickets.retry", "Try again")}
                    </button>
                  </div>
                )}
                {data !== null && tickets.length === 0 && (
                  <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("support.tickets.none", "No tickets yet. Click New Ticket to raise the first one.")}</p>
                )}
                {data !== null && tickets.length > 0 && filtered.length === 0 && (
                  <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("support.tickets.empty", "No tickets match these filters.")}</p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      <TicketDrawer id={viewId} detail={detail} error={detailError} actor={actor} onClose={closeTicket} onRetry={() => viewId && openTicket(viewId)} onChange={onDetailChanged} onDeleted={onTicketDeleted} />

      <NewTicketDrawer key={newKey} open={newOpen} calls={callOptions} agents={agentOptions} actor={actor} onClose={() => setNewOpen(false)} onCreated={handleCreated} />
    </div>
  );
}
