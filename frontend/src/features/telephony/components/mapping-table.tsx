"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, PhoneCall, PhoneIncoming, PhoneOutgoing, Search, Trash2, User } from "lucide-react";
import type { AgentRoutingRuleRecord } from "@/features/telephony/api/agent-routing-rules";
import { GlassSelect, rowIconButtonCls } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const PAGE_SIZES = [10, 25, 50];

/** Searchable, filterable, paginated table of routing rules. All rows are real backend rules —
 *  filtering and paging happen client-side over what the API returned. */
export function MappingTable({
  rules,
  onEdit,
  onDelete,
  emptyHint,
  className,
}: {
  rules: AgentRoutingRuleRecord[];
  onEdit: (rule: AgentRoutingRuleRecord) => void;
  onDelete: (rule: AgentRoutingRuleRecord) => void;
  emptyHint: string;
  className?: string;
}) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (direction !== "all" && r.direction !== direction) return false;
      if (status !== "all" && (status === "active") !== r.enabled) return false;
      if (q && !`${r.agentName ?? ""} ${r.phoneNumber ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rules, search, direction, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Filters or deletions can shrink the list below the stored page, so clamp it.
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  const cols = "grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_110px_96px]";

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-4", className)}>
      <div className="flex flex-wrap items-center gap-3">
        <label className="glass-pill flex h-11 min-w-[220px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("telephony.mapping.searchAgents", "Search agents...")}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
          />
        </label>
        <GlassSelect
          ariaLabel={t("telephony.mapping.direction", "Direction")}
          value={direction}
          onChange={(v) => {
            setDirection(v);
            setPage(1);
          }}
          className="w-[170px]"
          options={[
            { value: "all", label: t("telephony.mapping.allDirections", "All Directions") },
            { value: "inbound", label: t("telephony.mapping.inbound", "Inbound") },
            { value: "outbound", label: t("telephony.mapping.outbound", "Outbound") },
          ]}
        />
        <GlassSelect
          ariaLabel={t("telephony.mapping.status", "Status")}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          className="w-[150px]"
          options={[
            { value: "all", label: t("telephony.mapping.allStatus", "All Status") },
            { value: "active", label: t("telephony.mapping.active", "Active") },
            { value: "inactive", label: t("telephony.mapping.inactive", "Inactive") },
          ]}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-white bg-white/45 dark:border-white/10 dark:bg-white/[0.03]">
        <div className={cn("grid items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted", cols)}>
          <span>{t("telephony.agentMapping.agent", "Agent")}</span>
          <span>{t("telephony.mapping.callDirection", "Call Direction / Policy")}</span>
          <span>{t("telephony.agentMapping.number", "Phone Number")}</span>
          <span>{t("telephony.mapping.status", "Status")}</span>
          <span className="text-right">{t("telephony.agentMapping.actions", "Actions")}</span>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {rows.length === 0 ? (
            <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
              <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={28} />
              <p className="max-w-md text-sm text-ink-muted dark:text-ink-dark-muted">
                {rules.length === 0 ? emptyHint : t("telephony.mapping.noMatches", "No mappings match these filters.")}
              </p>
            </div>
          ) : (
            rows.map((rule) => {
              const inbound = rule.direction === "inbound";
              const DirIcon = inbound ? PhoneIncoming : PhoneOutgoing;
              return (
                <div
                  key={rule.id}
                  className={cn("grid items-center gap-3 border-b border-accent-violet-500/[0.07] px-4 py-3.5 transition-colors last:border-b-0 hover:bg-white/50 dark:border-white/[0.06] dark:hover:bg-white/[0.04]", cols)}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-accent-violet-600 dark:text-accent-violet-300">
                      <User size={18} />
                    </span>
                    <span className="truncate text-[14px] font-bold text-ink dark:text-ink-dark" title={rule.agentName ?? undefined}>
                      {rule.agentName ?? t("telephony.agentMapping.unknownAgent", "Unknown agent")}
                    </span>
                  </div>

                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]",
                        inbound
                          ? "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300"
                          : "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
                      )}
                    >
                      <DirIcon size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-ink dark:text-ink-dark">
                        {inbound ? t("telephony.mapping.inbound", "Inbound") : t("telephony.mapping.outbound", "Outbound")}
                      </p>
                      <p className="truncate text-[12.5px] text-ink-muted dark:text-ink-dark-muted">
                        {inbound
                          ? t("telephony.agentMapping.handlesInbound", "Handles inbound calls to")
                          : t("telephony.agentMapping.makesOutbound", "Makes outbound calls via")}
                      </p>
                    </div>
                  </div>

                  <span className="truncate font-mono text-[13.5px] text-ink dark:text-ink-dark" title={rule.phoneNumber ?? undefined}>
                    {rule.phoneNumber ?? t("telephony.agentMapping.unknownNumber", "Unknown number")}
                  </span>

                  <span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold",
                        rule.enabled
                          ? "bg-status-success-bg text-status-success-text dark:bg-status-success/[0.12] dark:text-status-success"
                          : "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]"
                      )}
                    >
                      <span className={cn("h-1.5 w-1.5 rounded-full", rule.enabled ? "bg-status-success" : "bg-[#ef4444]")} />
                      {rule.enabled ? t("telephony.mapping.active", "Active") : t("telephony.mapping.inactive", "Inactive")}
                    </span>
                  </span>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(rule)}
                      aria-label={t("common.edit", "Edit")}
                      title={t("common.edit", "Edit")}
                      className={cn(rowIconButtonCls, "border-accent-violet-500/25 bg-accent-violet-500/10 text-accent-violet-600 hover:bg-accent-violet-500/20 dark:text-accent-violet-300")}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(rule)}
                      aria-label={t("common.delete", "Delete")}
                      title={t("common.delete", "Delete")}
                      className={cn(rowIconButtonCls, "border-[#ef4444]/55 bg-[#ef4444]/10 text-[#dc2626] hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white hover:shadow-[0_8px_18px_rgba(239,68,68,0.32)] dark:border-[#f87171]/45 dark:text-[#fca5a5] dark:hover:text-white")}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-ink-muted dark:text-ink-dark-muted">
          {filtered.length === 0
            ? t("telephony.mapping.showingNone", "Showing 0 mappings")
            : `${t("telephony.mapping.showing", "Showing")} ${start + 1} – ${start + rows.length} ${t("telephony.mapping.of", "of")} ${filtered.length} ${
                filtered.length === 1 ? t("telephony.mapping.mapping", "mapping") : t("telephony.mapping.mappings", "mappings")
              }`}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage(current - 1)}
            disabled={current <= 1}
            aria-label={t("common.previous", "Previous page")}
            className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40 dark:text-ink-dark"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="flex h-10 min-w-10 items-center justify-center rounded-[12px] border border-accent-violet-500/30 bg-accent-violet-500/10 px-3 text-[13.5px] font-bold text-accent-violet-600 dark:text-accent-violet-300">
            {current}
          </span>
          <button
            type="button"
            onClick={() => setPage(current + 1)}
            disabled={current >= pageCount}
            aria-label={t("common.next", "Next page")}
            className="glass-pill flex h-10 w-10 items-center justify-center rounded-[12px] text-ink transition-opacity disabled:opacity-40 dark:text-ink-dark"
          >
            <ChevronRight size={16} />
          </button>
          <GlassSelect
            up
            ariaLabel={t("telephony.mapping.pageSize", "Rows per page")}
            value={String(pageSize)}
            onChange={(v) => {
              setPageSize(Number(v));
              setPage(1);
            }}
            className="w-[130px]"
            options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} / ${t("telephony.mapping.perPage", "page")}` }))}
          />
        </div>
      </div>
    </div>
  );
}
