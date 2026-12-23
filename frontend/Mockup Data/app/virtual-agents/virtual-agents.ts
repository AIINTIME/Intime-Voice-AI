// Virtual Agents page mock data (design only, no backend).

/** Which picture to draw for an agent or a brand. The page maps each key to an icon. */
export type VirtualAgentIconKey = "headset" | "calendar" | "support" | "team" | "document";
export type BrandMarkKey = "hi-hello" | "aurevia" | "intime" | "excentra" | "taxmedha";

export interface VirtualAgentBrand {
  name: string;
  /** Second line under the name, for a two-line wordmark. */
  subName?: string;
  mark: BrandMarkKey;
}

/** The six orb colour sets the website's AI agents section uses (public/landing/assets/agents/orb-<tone>.webp), plus "lagoon" (public/virtual-agents/orb-lagoon.webp). */
export type OrbTone = "sunrise" | "forest" | "aurora" | "ember" | "garnet" | "meadow" | "lagoon";

export interface VirtualAgent {
  id: string;
  name: string;
  /** One of the Agent Studio categories, a typed "Other" category, or null. The list shows null as Other. */
  category: string | null;
  description: string;
  icon: VirtualAgentIconKey;
  /** Colours of the icon tile: background and icon. */
  tile: { bg: string; fg: string };
  /** The orb tone, its display name, and the website card's accent colour for that tone. */
  theme: { tone: OrbTone; name: string; hex: string };
  brand: VirtualAgentBrand;
}

export const virtualAgents: VirtualAgent[] = [
  {
    id: "va-sales",
    category: "Sales Lead Nurturer",
    name: "Sales Assistant",
    description: "Product inquiry, pricing & orders",
    icon: "headset",
    tile: { bg: "#dff1fb", fg: "#1479b8" },
    theme: { tone: "lagoon", name: "Lagoon", hex: "#1FC8C0" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-booking",
    category: "Healthcare Assistant",
    name: "Booking Agent",
    description: "Book, reschedule & manage appointments",
    icon: "calendar",
    tile: { bg: "#fde4ee", fg: "#c0245f" },
    theme: { tone: "forest", name: "Forest", hex: "#08C429" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-support",
    category: "Customer Support",
    name: "Support Agent",
    description: "Customer support & issue resolution",
    icon: "support",
    tile: { bg: "#dcf5e6", fg: "#16934f" },
    theme: { tone: "meadow", name: "Meadow", hex: "#00AFBF" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-hr",
    category: "HR Screener",
    name: "HR Assistant",
    description: "Hiring, policy & employee queries",
    icon: "team",
    tile: { bg: "#fdf0d2", fg: "#d28a0a" },
    theme: { tone: "ember", name: "Ember", hex: "#F0501E" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-tax",
    category: null,
    name: "Tax Advisor",
    description: "Tax queries, compliance & updates",
    icon: "document",
    tile: { bg: "#ece4fb", fg: "#6b35c8" },
    theme: { tone: "aurora", name: "Aurora", hex: "#9525FF" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-leads",
    category: "Sales Lead Nurturer",
    name: "Lead Qualifier",
    description: "Screen new leads & book demos",
    icon: "headset",
    tile: { bg: "#dff1fb", fg: "#1479b8" },
    theme: { tone: "sunrise", name: "Sunrise", hex: "#FF8000" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-feedback",
    category: "Survey Bot",
    name: "Feedback Collector",
    description: "Post-call surveys & satisfaction scores",
    icon: "support",
    tile: { bg: "#dcf5e6", fg: "#16934f" },
    theme: { tone: "garnet", name: "Garnet", hex: "#E0392F" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-reminders",
    category: "Collections Agent",
    name: "Payment Reminder",
    description: "Due-date reminders & payment follow-ups",
    icon: "calendar",
    tile: { bg: "#fde4ee", fg: "#c0245f" },
    theme: { tone: "aurora", name: "Aurora", hex: "#9525FF" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
  {
    id: "va-onboarding",
    category: "Employee Onboarding",
    name: "Onboarding Guide",
    description: "Welcome new employees & walk through setup",
    icon: "team",
    tile: { bg: "#fdf0d2", fg: "#d28a0a" },
    theme: { tone: "ember", name: "Ember", hex: "#F0501E" },
    brand: { name: "Hi & Hello", mark: "hi-hello" },
  },
];

/** Sample sales conversation shown by the shared talk page (/talk/[id]), one line at a time. */
export interface CallScriptLine {
  from: "agent" | "caller";
  text: string;
}

export const callScript: CallScriptLine[] = [
  { from: "caller", text: "Hi, I want to know about your voice AI solution." },
  { from: "agent", text: "Sure! I can help you with that. Are you looking for a solution for customer support, sales, or something else?" },
  { from: "caller", text: "It's for customer support. Can it handle multiple languages?" },
  { from: "agent", text: "Yes, it can handle multiple languages, including English, Hindi, Bengali, and many more, with natural and human-like voice." },
  { from: "caller", text: "Can it transfer a customer to a person when needed?" },
  { from: "agent", text: "Yes. It can recognize when someone needs more help and route the conversation to your support team." },
  { from: "caller", text: "Can we try it with our support questions?" },
  { from: "agent", text: "Of course. I can show you how it handles common questions and hands off anything it cannot resolve." },
  { from: "caller", text: "That would be helpful. Let's try a demo." },
  { from: "agent", text: "Absolutely. I can set up a demo with your support flow and preferred languages." },
];
