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
  Network,
  PhoneCall,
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
    label: "Calls",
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
    label: "SIP Trunk",
    href: "/calls/sip-trunk",
    icon: Network,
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
    label: "Evaluations",
    href: "/evaluations/quality-analysis",
    icon: CheckCircle2,
  },
  {
    label: "Integrations",
    href: "/integrations/crm",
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
    label: "Customer Support",
    href: "/campaigns/customer-support",
    icon: Headset,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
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
      { label: "Agent Studio", href: "/agent-studio/agents", icon: Bot },
      { label: "Second Brain", href: "/second-brain/telephone-gpt", icon: Sparkles },
      { label: "SIP Trunk", href: "/calls/sip-trunk", icon: Network },
      { label: "Telephony", href: "/telephony/phone-numbers", icon: PhoneCall },
      { label: "Widgets", href: "/widgets/email-marketing", icon: LayoutGrid },
    ],
  },
  {
    section: "Engage",
    items: [
      { label: "Calls", href: "/calls", icon: Phone },
      { label: "Contacts", href: "/calls/contacts", icon: Contact },
      { label: "Outbound Campaigns", href: "/calls/campaigns", icon: Megaphone },
      { label: "Campaign Management", href: "/campaigns/management", icon: KanbanSquare },
    ],
  },
  {
    section: "Optimize",
    items: [
      { label: "Evaluations", href: "/evaluations/quality-analysis", icon: CheckCircle2 },
      { label: "Integrations", href: "/integrations/crm", icon: Cable },
      { label: "Developers", href: "/developers/api-keys", icon: Server },
    ],
  },
  {
    section: "Account",
    items: [
      { label: "Customer Support", href: "/campaigns/customer-support", icon: Headset },
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
];
