import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Phone,
  Users,
  History,
  Megaphone,
  Network,
  Disc3,
  Bot,
  Wrench,
  Plug,
  BookOpen,
  FlaskConical,
  CheckCircle2,
  ShieldCheck,
  ClipboardCheck,
  Cable,
  Building2,
  Radio,
  PhoneCall,
  Settings,
  KeyRound,
  Webhook,
  Server,
  Sparkles,
  UserCircle,
  LayoutTemplate,
  PhoneOutgoing,
  LayoutGrid,
  Mail,
  Calculator,
  BarChart3,
  MessageSquareText,
  Puzzle,
  KanbanSquare,
  Headset,
  ScrollText,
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
    icon: Phone,
    children: [
      { label: "Contacts", href: "/calls/contacts", icon: Users },
      { label: "Call History", href: "/calls/history", icon: History },
      { label: "Outbound Campaigns", href: "/calls/campaigns", icon: Megaphone },
      { label: "SIP Trunk", href: "/calls/sip-trunk", icon: Network },
      { label: "Recordings", href: "/calls/recordings", icon: Disc3 },
    ],
  },
  {
    label: "Agent Studio",
    icon: Bot,
    children: [
      { label: "Agents", href: "/agent-studio/agents", icon: Bot },
      { label: "Tools", href: "/agent-studio/tools", icon: Wrench },
      { label: "MCPs", href: "/agent-studio/mcps", icon: Plug },
      { label: "Knowledge Base", href: "/agent-studio/knowledge-base", icon: BookOpen },
      { label: "Regression Tests", href: "/agent-studio/regression-tests", icon: FlaskConical },
    ],
  },
  {
    label: "Evaluations",
    icon: CheckCircle2,
    children: [
      { label: "Quality & Analysis", href: "/evaluations/quality-analysis", icon: ClipboardCheck },
      { label: "Compliance & Audit", href: "/evaluations/compliance-audit", icon: ShieldCheck },
      { label: "Audit Logs", href: "/evaluations/audit-logs", icon: ScrollText },
    ],
  },
  {
    label: "Integrations",
    icon: Cable,
    children: [
      { label: "CRM", href: "/integrations/crm", icon: Building2 },
      { label: "Omnichannel", href: "/integrations/omnichannel", icon: Radio },
      { label: "Telephony", href: "/integrations/telephony", icon: PhoneCall },
    ],
  },
  {
    label: "Developers",
    icon: Server,
    children: [
      { label: "API Keys", href: "/developers/api-keys", icon: KeyRound },
      { label: "Webhooks", href: "/developers/webhooks", icon: Webhook },
      { label: "MCP", href: "/developers/mcp", icon: Plug },
    ],
  },
  {
    label: "Second Brain",
    icon: Sparkles,
    children: [
      { label: "Telephone GPT", href: "/second-brain/telephone-gpt", icon: PhoneOutgoing },
      { label: "Prompt Builder", href: "/second-brain/prompt-builder", icon: Sparkles },
      { label: "Persona Builder", href: "/second-brain/persona-builder", icon: UserCircle },
      { label: "Template Builders", href: "/second-brain/template-builders", icon: LayoutTemplate },
    ],
  },
  {
    label: "Widgets",
    icon: LayoutGrid,
    children: [
      { label: "Email Marketing", href: "/widgets/email-marketing", icon: Mail },
      { label: "Lead Cost Calculator", href: "/widgets/lead-cost-calculator", icon: Calculator },
      { label: "ROI Calculator", href: "/widgets/roi-calculator", icon: BarChart3 },
      { label: "Call Script Builder", href: "/widgets/call-script-builder", icon: MessageSquareText },
      { label: "Widget Marketplace", href: "/widgets/marketplace", icon: Puzzle },
    ],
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
