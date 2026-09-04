import {
  Phone,
  PhoneOutgoing,
  PhoneIncoming,
  PhoneCall,
  PhoneMissed,
  Percent,
  Voicemail,
  CheckCircle2,
  Timer,
  Users,
  Star,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import type { DashboardKpis } from "@/features/dashboard/api/dashboard";

function buildGroups(k: DashboardKpis) {
  return [
    {
      label: "Call Performance",
      items: [
        { label: "Total Calls", value: k.totalCalls.toLocaleString(), icon: Phone },
        { label: "Total Billed Duration", value: `${k.totalBilledDurationMin.toLocaleString()} min`, icon: Timer },
        { label: "Total Contacts Created", value: k.totalContactsCreated.toLocaleString(), icon: Users },
        { label: "Success Rate", value: `${k.successRate}%`, icon: CheckCircle2 },
      ],
    },
    {
      label: "Outbound · per dial",
      items: [
        { label: "Dials", value: k.dials.toLocaleString(), icon: PhoneOutgoing },
        { label: "Connects", value: k.connects.toLocaleString(), icon: PhoneCall },
        { label: "Connect Rate", value: `${k.connectRate}%`, icon: Percent },
        { label: "Voicemails", value: k.voicemails.toLocaleString(), icon: Voicemail },
      ],
    },
    {
      label: "Outbound · per outreach",
      items: [
        { label: "Outreaches", value: k.outreaches.toLocaleString(), icon: Phone },
        { label: "Reached", value: k.reached.toLocaleString(), icon: CheckCircle2 },
        { label: "Reach Rate", value: `${k.reachRate}%`, icon: Percent },
        { label: "Qualified Leads", value: k.qualifiedLeads.toLocaleString(), icon: Star },
      ],
    },
    {
      label: "Inbound",
      items: [
        { label: "Received", value: k.received.toLocaleString(), icon: PhoneIncoming },
        { label: "Answered", value: k.answered.toLocaleString(), icon: CheckCircle2 },
        { label: "Answer Rate", value: `${k.answerRate}%`, icon: Percent },
        { label: "Missed", value: k.missed.toLocaleString(), icon: PhoneMissed },
      ],
    },
  ];
}

export function KpiTable({ data }: { data: DashboardKpis }) {
  const groups = buildGroups(data);

  return (
    <GlassCard className="overflow-hidden border-2 border-ink/30 p-0 dark:border-white/25">
      <div className="grid grid-cols-1 divide-y divide-ink/10 dark:divide-white/10 xl:grid-cols-4 xl:divide-x xl:divide-y-0">
        {groups.map((group) => (
          <div key={group.label} className="p-4">
            <p className="mb-2 truncate text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {group.label}
            </p>
            <table className="w-full border-collapse">
              <tbody>
                {group.items.map((kpi, i) => {
                  const Icon = kpi.icon;
                  return (
                    <tr
                      key={kpi.label}
                      className={cn(
                        i !== 0 && "border-t border-ink/5 dark:border-white/5"
                      )}
                    >
                      <td className="w-7 py-1.5 pr-2">
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-base shadow-neu-raised-sm dark:bg-base-dark dark:shadow-neu-raised-dark">
                          <Icon size={13} strokeWidth={2} />
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                        {kpi.label}
                      </td>
                      <td className="whitespace-nowrap py-1.5 text-right font-display text-base font-bold text-ink dark:text-ink-dark">
                        {kpi.value}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}
