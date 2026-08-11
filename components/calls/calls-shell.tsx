"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/top-bar";
import { useT } from "@/lib/i18n/language-provider";

const subTabs = [
  { label: "Contacts", href: "/calls/contacts", key: "calls.shell.tabs.contacts" },
  { label: "Call History", href: "/calls/history", key: "calls.shell.tabs.callHistory" },
  { label: "Outbound Campaigns", href: "/calls/campaigns", key: "calls.shell.tabs.outboundCampaigns" },
  { label: "SIP Trunk", href: "/calls/sip-trunk", key: "calls.shell.tabs.sipTrunk" },
  { label: "Recordings", href: "/calls/recordings", key: "calls.shell.tabs.recordings" },
];

export function CallsSubTabs() {
  const t = useT();
  const pathname = usePathname();
  const activeIdx = subTabs.findIndex((tab) => tab.href === pathname);
  const activeHref = activeIdx === -1 ? subTabs[0].href : pathname;

  return (
    <div className="flex h-14 w-full shrink-0 items-stretch bg-[#0F2A6B] px-6">
      {subTabs.map((tab, i) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "relative flex flex-1 items-center justify-center text-sm font-medium transition-colors duration-150 ease-soft",
              i > 0 && "border-l border-white/25",
              active
                ? "text-white"
                : "text-white/60 hover:text-white/90"
            )}
          >
            {t(tab.key, tab.label)}
            {active && (
              <span className="absolute inset-x-6 -bottom-[1px] h-0.5 rounded-full bg-white" />
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function CallsPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("calls.shell.title", "Calls")} />
      <CallsSubTabs />
    </div>
  );
}

/** Fixed filter/toolbar row beneath the sub-tab bar. h-14 min, can grow to include a stat strip. */
export function ToolbarRow({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-3 border-b border-ink/10 bg-base/60 px-6 py-3 dark:border-white/10 dark:bg-white/[0.02]",
        className
      )}
    >
      {children}
    </div>
  );
}

/** The single scrolling region per view. Everything upstream must stay fixed-height. */
export function ContentRegion({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("scrollbar-thin min-h-0 flex-1 overflow-y-auto", className)}>
      {children}
    </div>
  );
}
