"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronsLeft, ChevronsRight, Mic } from "lucide-react";
import { navItems, isNavGroup, type NavGroup } from "@/lib/nav-config";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

// Maps nav-config.ts labels to stable i18n keys. Falls back to the raw
// label text (from nav-config.ts) if a label isn't present here.
const NAV_LABEL_KEYS: Record<string, string> = {
  "Dashboard": "sidebar.nav.dashboard",
  "Calls": "sidebar.nav.calls",
  "Contacts": "sidebar.nav.calls.contacts",
  "Call History": "sidebar.nav.calls.callHistory",
  "Outbound Campaigns": "sidebar.nav.calls.outboundCampaigns",
  "SIP Trunk": "sidebar.nav.calls.sipTrunk",
  "Recordings": "sidebar.nav.calls.recordings",
  "Agent Studio": "sidebar.nav.agentStudio",
  "Agents": "sidebar.nav.agentStudio.agents",
  "Tools": "sidebar.nav.agentStudio.tools",
  "MCPs": "sidebar.nav.agentStudio.mcps",
  "Knowledge Base": "sidebar.nav.agentStudio.knowledgeBase",
  "Regression Tests": "sidebar.nav.agentStudio.regressionTests",
  "Evaluations": "sidebar.nav.evaluations",
  "Quality & Analysis": "sidebar.nav.evaluations.qualityAnalysis",
  "Compliance & Audit": "sidebar.nav.evaluations.complianceAudit",
  "Audit Logs": "sidebar.nav.evaluations.auditLogs",
  "Integrations": "sidebar.nav.integrations",
  "CRM": "sidebar.nav.integrations.crm",
  "Omnichannel": "sidebar.nav.integrations.omnichannel",
  "Telephony": "sidebar.nav.integrations.telephony",
  "Developers": "sidebar.nav.developers",
  "API Keys": "sidebar.nav.developers.apiKeys",
  "Webhooks": "sidebar.nav.developers.webhooks",
  "MCP": "sidebar.nav.developers.mcp",
  "Second Brain": "sidebar.nav.secondBrain",
  "Telephone GPT": "sidebar.nav.secondBrain.telephoneGpt",
  "Prompt Builder": "sidebar.nav.secondBrain.promptBuilder",
  "Persona Builder": "sidebar.nav.secondBrain.personaBuilder",
  "Template Builders": "sidebar.nav.secondBrain.templateBuilders",
  "Widgets": "sidebar.nav.widgets",
  "Email Marketing": "sidebar.nav.widgets.emailMarketing",
  "Lead Cost Calculator": "sidebar.nav.widgets.leadCostCalculator",
  "ROI Calculator": "sidebar.nav.widgets.roiCalculator",
  "Call Script Builder": "sidebar.nav.widgets.callScriptBuilder",
  "Widget Marketplace": "sidebar.nav.widgets.widgetMarketplace",
  "Campaign Management": "sidebar.nav.campaignManagement",
  "Customer Support": "sidebar.nav.customerSupport",
  "Settings": "sidebar.nav.settings",
};

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();
  const [collapsed, setCollapsed] = useState(true);
  const navLabel = (label: string) => t(NAV_LABEL_KEYS[label] ?? `sidebar.nav.${label}`, label);

  const activeGroupLabel = navItems.find(
    (item) =>
      isNavGroup(item) &&
      item.children.some((c) => pathname.startsWith(c.href))
  )?.label;

  const [openGroups, setOpenGroups] = useState<string[]>(
    activeGroupLabel ? [activeGroupLabel] : []
  );

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) =>
      prev.includes(label) ? prev.filter((g) => g !== label) : [...prev, label]
    );
  };

  const handleGroupClick = (item: NavGroup) => {
    if (collapsed) {
      router.push(item.children[0].href);
      setOpenGroups((prev) => (prev.includes(item.label) ? prev : [...prev, item.label]));
      return;
    }
    toggleGroup(item.label);
  };

  return (
    <aside
      className={cn(
        "relative z-20 flex h-screen shrink-0 flex-col border-r border-black/20 bg-white/70 backdrop-blur-xl transition-all duration-300 ease-soft",
        "dark:border-black/40 dark:bg-white/5",
        collapsed ? "w-[76px]" : "w-[260px]"
      )}
    >
      {/* Logo */}
      <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-accent shadow-neu-raised-sm">
          <Mic size={18} className="text-white" />
        </div>
        {!collapsed && (
          <span className="font-display text-lg font-bold tracking-tight text-ink dark:text-ink-dark">
            {t("sidebar.brand", "Intime Voice AI")}
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="scrollbar-none flex-1 overflow-y-auto px-3 py-2">
        <ul className="flex flex-col divide-y divide-ink/5 dark:divide-white/5">
          {navItems.map((item) => {
            if (!isNavGroup(item)) {
              const active = pathname === item.href;
              return (
                <li key={item.label} className="py-0.5">
                  <Link
                    href={item.href}
                    title={collapsed ? navLabel(item.label) : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ease-soft",
                      active
                        ? "bg-gradient-accent-soft text-accent-violet-600 dark:text-accent-blue-300"
                        : "text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/5"
                    )}
                  >
                    <item.icon
                      size={21}
                      className={cn(!active && "opacity-70")}
                      strokeWidth={active ? 2.4 : 2}
                    />
                    {!collapsed && <span>{navLabel(item.label)}</span>}
                  </Link>
                </li>
              );
            }

            const isOpen = openGroups.includes(item.label);
            const groupActive = item.children.some((c) =>
              pathname.startsWith(c.href)
            );

            return (
              <li key={item.label} className="py-0.5">
                <button
                  onClick={() => handleGroupClick(item)}
                  title={collapsed ? navLabel(item.label) : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ease-soft",
                    groupActive
                      ? "text-accent-violet-600 dark:text-accent-blue-300"
                      : "text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/5"
                  )}
                >
                  <item.icon
                    size={21}
                    className={cn(!groupActive && "opacity-70")}
                    strokeWidth={groupActive ? 2.4 : 2}
                  />
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-left">{navLabel(item.label)}</span>
                      <ChevronDown
                        size={16}
                        className={cn(
                          "shrink-0 transition-transform duration-200 ease-soft",
                          isOpen && "rotate-180"
                        )}
                      />
                    </>
                  )}
                </button>

                {!collapsed && (
                  <div
                    className={cn(
                      "grid overflow-hidden transition-all duration-300 ease-soft",
                      isOpen
                        ? "grid-rows-[1fr] opacity-100"
                        : "grid-rows-[0fr] opacity-0"
                    )}
                  >
                    <div className="min-h-0">
                      <ul className="ml-[26px] flex flex-col gap-0.5 border-l border-ink/10 py-1 pl-4 dark:border-white/10">
                        {item.children.map((child) => {
                          const childActive = pathname.startsWith(child.href);
                          return (
                            <li key={child.href}>
                              <Link
                                href={child.href}
                                className={cn(
                                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-200 ease-soft",
                                  childActive
                                    ? "bg-gradient-accent-soft text-accent-violet-600 dark:text-accent-blue-300"
                                    : "text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/5"
                                )}
                              >
                                <child.icon size={16} className="opacity-70" />
                                <span>{navLabel(child.label)}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Footer: collapse toggle */}
      <div className="shrink-0 border-t border-ink/10 p-3 dark:border-white/10">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-base py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
        >
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          {!collapsed && <span>{t("sidebar.collapse", "Collapse")}</span>}
        </button>
      </div>
    </aside>
  );
}
