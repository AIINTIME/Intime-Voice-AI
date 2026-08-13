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
    href: "/calls/contacts",
    icon: Phone,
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
