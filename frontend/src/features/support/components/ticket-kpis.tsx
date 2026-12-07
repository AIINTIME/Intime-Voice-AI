import { CircleCheck, Clock, Flag, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import type { TicketSummary } from "@/features/support/api/support";
import { priorityLabel, type TicketPriority } from "@mock/support/support";

/** The four headline cards of the Support Tickets page. Each has its own layout, and every number is worked out from the tickets on screen.
 *  They are kept short so the list below shows five tickets at once. */

const CARD = "relative flex h-[96px] min-w-[220px] flex-1 basis-[220px] max-sm:h-auto max-sm:min-h-[96px] max-sm:min-w-0 max-sm:py-3 items-center overflow-hidden rounded-[22px] shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]";
const PRIORITIES: TicketPriority[] = ["urgent", "high", "medium", "low"];
const PRIORITY_BAR: Record<TicketPriority, string> = { urgent: "#B42318", high: "#E5484D", medium: "#E0A100", low: "#4A83E8" };
const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** Total: the number on the left with an accent stripe, and the split by status on the right. */
export function TotalCard({ tickets }: { tickets: TicketSummary[] }) {
  const t = useT();
  const split = [
    { label: t("support.tickets.kpi.open", "Open"), n: tickets.filter((x) => x.status === "open").length, color: "#4A83E8" },
    { label: t("support.tickets.kpi.inProgress", "In Progress"), n: tickets.filter((x) => x.status === "in-progress").length, color: "#F27B2B" },
    { label: t("support.tickets.kpi.waiting", "Waiting"), n: tickets.filter((x) => x.status === "waiting-on-client").length, color: "#E0A100" },
    { label: t("support.tickets.kpi.done", "Done"), n: tickets.filter((x) => x.status === "resolved" || x.status === "closed").length, color: "#1E9E5A" },
  ];
  return (
    <div className={cn(CARD, "gap-4 border-l-[5px] border-[#1E9E5A] bg-white/90 pl-4 pr-4")}>
      <span className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#DFF4E8] text-[#1E9E5A]">
        <Ticket size={24} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[14px] font-medium text-ink">{t("support.tickets.kpi.total", "Total Tickets")}</p>
        <p className="font-display text-[30px] font-bold leading-tight tracking-[-0.02em] text-ink">{tickets.length}</p>
      </div>
      <ul className="ml-auto flex shrink-0 flex-col gap-1 border-l border-ink/10 pl-4 text-[12.5px]" aria-label={t("support.tickets.kpi.byStatus", "Tickets by status")}>
        {split.map((x) => (
          <li key={x.label} className="flex items-center gap-2 text-ink-muted">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden="true" />
            <span className="min-w-[68px]">{x.label}</span>
            <span className="font-bold text-ink">{x.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Priority: every ticket counted by priority, as four tiles. */
export function PriorityCard({ tickets }: { tickets: TicketSummary[] }) {
  const t = useT();
  return (
    <div className={cn(CARD, "flex-col items-stretch justify-center gap-1.5 bg-gradient-to-br from-[#E6F0FD] to-white px-4")}>
      <div className="flex items-center gap-2">
        <Flag size={16} strokeWidth={2} className="text-[#4A83E8]" aria-hidden="true" />
        <p className="truncate text-[14px] font-medium text-ink">{t("support.tickets.kpi.priority", "Priority")}</p>
      </div>
      <ul className="grid grid-cols-4 gap-2 max-sm:gap-1.5" aria-label={t("support.tickets.kpi.byPriority", "Tickets by priority")}>
        {PRIORITIES.map((p) => (
          <li key={p} className="flex items-center gap-2 rounded-xl bg-white/80 px-2.5 py-1.5 max-sm:flex-col max-sm:items-start max-sm:gap-1 max-sm:px-2 shadow-[inset_0_0_0_1px_rgba(19,43,32,0.06)]">
            <span className="h-8 w-1 shrink-0 rounded-full max-sm:h-1 max-sm:w-full" style={{ background: PRIORITY_BAR[p] }} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-display text-[22px] font-bold leading-none text-ink">{tickets.filter((x) => x.priority === p).length}</span>
              <span className="block truncate text-[11.5px] text-ink-muted">{priorityLabel[p]}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** In Progress: the number, and a bar split by priority with the count inside each part, so the urgent ones stand out. */
export function InProgressCard({ tickets }: { tickets: TicketSummary[] }) {
  const t = useT();
  const rows = tickets.filter((x) => x.status === "in-progress");
  const byPriority = PRIORITIES.map((p) => ({ p, n: rows.filter((x) => x.priority === p).length })).filter((x) => x.n > 0);
  const none = t("support.tickets.kpi.none", "none");
  return (
    <div className={cn(CARD, "flex-col items-stretch justify-center gap-1 bg-gradient-to-br from-[#FDEFE2] to-white px-4")}>
      <div className="flex items-center gap-2">
        <Clock size={17} strokeWidth={2} className="text-[#F27B2B]" aria-hidden="true" />
        <p className="truncate text-[14px] font-medium text-ink">{t("support.tickets.kpi.inProgress", "In Progress")}</p>
      </div>
      <div className="flex items-center gap-4">
        <p className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-ink">{rows.length}</p>
        <div className="flex h-[22px] flex-1 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={byPriority.map(({ p, n }) => `${n} ${priorityLabel[p]}`).join(", ") || none}>
          {byPriority.map(({ p, n }) => (
            <span key={p} title={`${priorityLabel[p]}: ${n}`} className="flex items-center justify-center text-[11px] font-bold text-white" style={{ flexGrow: n, background: PRIORITY_BAR[p] }}>
              {n}
            </span>
          ))}
        </div>
      </div>
      <p className="text-[11.5px] text-ink-muted">
        {t("support.tickets.kpi.byPriorityShort", "By priority")}: {byPriority.map(({ p }) => priorityLabel[p]).join(" · ") || none}
      </p>
    </div>
  );
}

/** Resolved: a solid green card with the resolution rate and a bar that fills to that rate. */
export function ResolvedCard({ tickets }: { tickets: TicketSummary[] }) {
  const t = useT();
  const resolved = tickets.filter((x) => x.status === "resolved").length;
  const rate = percent(resolved, tickets.length);
  const word = t("support.tickets.kpi.resolvedLower", "resolved");
  return (
    <div className={cn(CARD, "gap-3 bg-gradient-to-br from-[#1E9E5A] to-[#127A43] px-4 text-white")}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 truncate text-[14px] font-medium text-white/90">
          <CircleCheck size={16} aria-hidden="true" />
          {t("support.tickets.kpi.resolved", "Resolved")}
        </p>
        <p className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em]">{resolved}</p>
      </div>
      <div className="ml-2 flex min-w-[90px] flex-1 flex-col items-end gap-1.5">
        <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-bold">{rate}% {word}</span>
        <div className="h-[10px] w-full overflow-hidden rounded-full bg-white/25" role="img" aria-label={`${rate}% ${word}`}>
          <span className="block h-full rounded-full bg-white" style={{ width: `${rate}%` }} />
        </div>
      </div>
    </div>
  );
}
