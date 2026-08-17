"use client";

import { Route, Plus } from "lucide-react";
import { TabPanel } from "./shared";
import { useT } from "@/lib/i18n/language-provider";

const rules = [
  { did: "+91 22 6891 0110", agent: "this agent", note: "Primary admissions line" },
  { did: "+91 22 6891 0111", agent: "this agent", note: "Overflow line" },
];

export function RoutingTab({ agentId }: { agentId: string }) {
  const t = useT();
  return (
    <TabPanel>
      <div className="flex items-center justify-between border-b border-accent-teal-200/50 pb-2">
        <div className="flex items-center gap-2 text-accent-teal-700 dark:text-accent-teal-300">
          <Route size={15} />
          <h3 className="text-sm font-bold">{t("agentStudio.builder.tabs.routing.sectionTitle", "Inbound Routing")}</h3>
        </div>
        <button className="flex items-center gap-1 text-xs font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-300">
          <Plus size={13} /> {t("agentStudio.builder.tabs.routing.addRule", "Add Rule")}
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-ink/10 dark:border-white/10">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
              <th className="w-[40%] px-3 py-2">{t("agentStudio.builder.tabs.routing.did", "DID")}</th>
              <th className="w-[35%] px-3 py-2">{t("agentStudio.builder.tabs.routing.routesTo", "Routes To")}</th>
              <th className="w-[25%] px-3 py-2">{t("agentStudio.builder.tabs.routing.note", "Note")}</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.did} className="border-b border-ink/10 last:border-0 dark:border-white/10">
                <td className="truncate px-3 py-2.5 font-mono text-xs text-ink dark:text-ink-dark">{r.did}</td>
                <td className="truncate px-3 py-2.5 text-ink dark:text-ink-dark">{r.agent}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </TabPanel>
  );
}
