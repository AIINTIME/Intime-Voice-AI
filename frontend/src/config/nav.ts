import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Phone,
  Bot,
  CheckCircle2,
  Cable,
  Settings,
  Server,
  Sparkles,
  LayoutGrid,
  KanbanSquare,
  Headset,
  Contact,
  Megaphone,
  PhoneCall,
  FlaskConical,
  TrendingUp,
  Gauge,
  ScrollText,
  BotMessageSquare,
} from "lucide-react";

export interface NavChild {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  children: NavChild[];
}

export interface NavSingle {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Section root. When set, every page under it keeps this item highlighted (e.g. all Agent Studio tabs). */
  matchPrefix?: string;
}

export type NavItem = NavGroup | NavSingle;

// Section headings group the flat nav into the way an operator actually works a
// voice-agent platform: build an agent, send it out to make calls, then improve it.
export interface NavSection {
  section: string;
  items: NavItem[];
}

export function isNavGroup(item: NavItem): item is NavGroup {
  return "children" in item;
}

export const navItems: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Call History",
    href: "/calls",
    icon: Phone,
  },
  {
    label: "Contacts",
    href: "/calls/contacts",
    icon: Contact,
  },
  {
    label: "Outbound Campaigns",
    href: "/calls/campaigns",
    icon: Megaphone,
  },
  {
    label: "Campaign Results",
    href: "/calls/campaigns/results",
    icon: TrendingUp,
  },
  {
    label: "Telephony",
    href: "/telephony/phone-numbers",
    icon: PhoneCall,
  },
  {
    label: "Agent Studio",
    href: "/agent-studio/agents",
    icon: Bot,
  },
  {
    label: "Simulation",
    href: "/simulation",
    icon: FlaskConical,
  },
  {
    label: "Evaluations",
    href: "/evaluations/evaluators",
    icon: CheckCircle2,
  },
  {
    label: "Integrations",
    href: "/integrations",
    icon: Cable,
  },
  {
    label: "Developers",
    href: "/developers/api-keys",
    icon: Server,
  },
  {
    label: "Second Brain",
    href: "/second-brain/telephone-gpt",
    icon: Sparkles,
  },
  {
    label: "Widgets",
    href: "/widgets/email-marketing",
    icon: LayoutGrid,
  },
  {
    label: "Campaign Management",
    href: "/campaigns/management",
    icon: KanbanSquare,
  },
  {
    label: "Virtual Agents",
    href: "/virtual-agents",
    icon: BotMessageSquare,
  },
  {
    label: "Customer Support",
    href: "/campaigns/customer-support",
    icon: Headset,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
  },
  {
    label: "Audit Logs",
    href: "/audit-logs",
    icon: ScrollText,
  },
];

// Grouped view of the same destinations. The sidebar renders these sections so the
// nav reads as a workflow (Build -> Engage -> Optimize) instead of a flat 14-item list.
// Every href here already exists in navItems above; nothing new is introduced.
export const navSections: NavSection[] = [
  {
    section: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    section: "Build",
    items: [
      { label: "Agent Studio", href: "/agent-studio/agents", icon: Bot, matchPrefix: "/agent-studio" },
      { label: "Second Brain", href: "/second-brain/telephone-gpt", icon: Sparkles, matchPrefix: "/second-brain" },
      { label: "Telephony", href: "/telephony/phone-numbers", icon: PhoneCall, matchPrefix: "/telephony" },
    ],
  },
  {
    section: "Engage",
    items: [
      { label: "Call History", href: "/calls", icon: Phone },
      { label: "Contacts", href: "/calls/contacts", icon: Contact },
      { label: "Outbound Campaigns", href: "/calls/campaigns", icon: Megaphone },
      { label: "Campaign Results", href: "/calls/campaigns/results", icon: TrendingUp },
      { label: "Campaign Management", href: "/campaigns/management", icon: KanbanSquare },
      { label: "Virtual Agents", href: "/virtual-agents", icon: BotMessageSquare, matchPrefix: "/virtual-agents" },
    ],
  },
  {
    section: "Optimize",
    items: [
      { label: "Simulation", href: "/simulation", icon: FlaskConical, matchPrefix: "/simulation" },
      { label: "Evaluations", href: "/evaluations/evaluators", icon: CheckCircle2, matchPrefix: "/evaluations" },
      { label: "Usage", href: "/usage", icon: Gauge },
      { label: "Integrations", href: "/integrations", icon: Cable },
      { label: "Developers", href: "/developers/api-keys", icon: Server, matchPrefix: "/developers" },
    ],
  },
  {
    section: "Account",
    items: [
      { label: "Customer Support", href: "/campaigns/customer-support", icon: Headset },
      { label: "Settings", href: "/settings", icon: Settings },
      // Admin only (canOpenPath in lib/auth/roles.ts): the sidebar hides it from everyone else.
      { label: "Audit Logs", href: "/audit-logs", icon: ScrollText },
    ],
  },
];

/** The nav item (and the root it matches on) that owns a pathname. The longest matching root wins, so
 *  sibling routes like "Calls" -> /calls and "Contacts" -> /calls/contacts don't both light up. */
export function findActiveNavItem(pathname: string | null): { href: string; label: string; icon: LucideIcon } | null {
  if (!pathname) return null;
  let best: { root: string; href: string; label: string; icon: LucideIcon } | null = null;
  for (const group of navSections) {
    for (const item of group.items) {
      const href = "href" in item ? item.href : item.children[0].href;
      const root = ("matchPrefix" in item && item.matchPrefix) || href;
      const hit = root === "/dashboard" ? pathname === root : pathname === root || pathname.startsWith(root + "/");
      if (hit && (!best || root.length > best.root.length)) best = { root, href, label: item.label, icon: item.icon };
    }
  }
  return best;
}
