import {
  Banknote,
  Briefcase,
  GraduationCap,
  Headset,
  HeartPulse,
  House,
  Landmark,
  ListChecks,
  Megaphone,
  ScanSearch,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export type CategoryTint = "indigo" | "blue" | "red" | "green" | "orange";

export interface AgentCategory {
  /** Stored on the agent's `industry` field, so no schema change is needed. */
  label: string;
  hint: string;
  icon: LucideIcon;
  tint: CategoryTint;
}

export const agentCategories: AgentCategory[] = [
  { label: "Realty Advisor", hint: "Real Estate Lead Qualification", icon: House, tint: "indigo" },
  { label: "Admission Counsellor", hint: "Student Admissions", icon: GraduationCap, tint: "blue" },
  { label: "AI Interviewer", hint: "Mock Interviews & Assessments", icon: ScanSearch, tint: "red" },
  { label: "Customer Support", hint: "Support & Issue Resolution", icon: Headset, tint: "green" },
  { label: "College Counsellor", hint: "Student Wellness & Guidance", icon: GraduationCap, tint: "indigo" },
  { label: "Healthcare Assistant", hint: "Appointment Scheduling", icon: HeartPulse, tint: "red" },
  { label: "Collections Agent", hint: "Payment Follow-ups", icon: Banknote, tint: "orange" },
  { label: "Insurance Advisor", hint: "Policy Information & Renewal", icon: ShieldCheck, tint: "green" },
  { label: "Sales Lead Nurturer", hint: "Outbound Lead Engagement", icon: Megaphone, tint: "red" },
  { label: "Banking Assistant", hint: "Loan Eligibility & Support", icon: Landmark, tint: "blue" },
  { label: "HR Screener", hint: "Candidate Pre-screening", icon: Briefcase, tint: "orange" },
  { label: "Survey Bot", hint: "Customer Feedback Calls", icon: ListChecks, tint: "green" },
];

/** Full class strings (not interpolated) so Tailwind can see every one of them. */
export const tintStyles: Record<
  CategoryTint,
  { soft: string; solid: string; chip: string; chipSelected: string; row: string; bar: string }
> = {
  indigo: {
    soft: "bg-[rgba(99,102,241,0.15)] text-[#4f46e5] dark:bg-[rgba(99,102,241,0.22)] dark:text-[#a5b4fc]",
    solid: "bg-[linear-gradient(145deg,#818cf8,#4f46e5)] shadow-[0_12px_24px_rgba(79,70,229,0.32),inset_0_1px_0_rgba(255,255,255,0.5)]",
    chip: "border-[rgba(99,102,241,0.25)] bg-[rgba(99,102,241,0.08)] text-[#4338ca] hover:bg-[rgba(99,102,241,0.16)] dark:text-[#c7d2fe]",
    chipSelected: "border-[#4f46e5] bg-[rgba(99,102,241,0.2)] text-[#4338ca] shadow-[0_4px_12px_rgba(79,70,229,0.25)] dark:text-[#e0e7ff]",
    row: "bg-[linear-gradient(90deg,rgba(99,102,241,0.2),rgba(99,102,241,0.06))] shadow-[0_6px_18px_rgba(79,70,229,0.14)]",
    bar: "bg-[#4f46e5]",
  },
  blue: {
    soft: "bg-[rgba(59,130,246,0.15)] text-[#2563eb] dark:bg-[rgba(59,130,246,0.22)] dark:text-[#93b4fb]",
    solid: "bg-[linear-gradient(145deg,#4f9bff,#2563eb)] shadow-[0_12px_24px_rgba(37,99,235,0.32),inset_0_1px_0_rgba(255,255,255,0.5)]",
    chip: "border-[rgba(59,130,246,0.25)] bg-[rgba(59,130,246,0.08)] text-[#1d4ed8] hover:bg-[rgba(59,130,246,0.16)] dark:text-[#bfd3ff]",
    chipSelected: "border-[#2563eb] bg-[rgba(59,130,246,0.2)] text-[#1d4ed8] shadow-[0_4px_12px_rgba(37,99,235,0.25)] dark:text-[#dbe7ff]",
    row: "bg-[linear-gradient(90deg,rgba(59,130,246,0.2),rgba(59,130,246,0.06))] shadow-[0_6px_18px_rgba(37,99,235,0.14)]",
    bar: "bg-[#2563eb]",
  },
  red: {
    soft: "bg-[rgba(239,68,68,0.14)] text-[#dc2626] dark:bg-[rgba(239,68,68,0.22)] dark:text-[#fca5a5]",
    solid: "bg-[linear-gradient(145deg,#ff8a8a,#ef4444)] shadow-[0_12px_24px_rgba(239,68,68,0.3),inset_0_1px_0_rgba(255,255,255,0.5)]",
    chip: "border-[rgba(239,68,68,0.25)] bg-[rgba(239,68,68,0.07)] text-[#b91c1c] hover:bg-[rgba(239,68,68,0.15)] dark:text-[#fecaca]",
    chipSelected: "border-[#ef4444] bg-[rgba(239,68,68,0.18)] text-[#b91c1c] shadow-[0_4px_12px_rgba(239,68,68,0.25)] dark:text-[#fee2e2]",
    row: "bg-[linear-gradient(90deg,rgba(239,68,68,0.17),rgba(239,68,68,0.05))] shadow-[0_6px_18px_rgba(239,68,68,0.14)]",
    bar: "bg-[#ef4444]",
  },
  green: {
    soft: "bg-[rgba(34,197,94,0.15)] text-[#16a34a] dark:bg-[rgba(34,197,94,0.22)] dark:text-[#86efac]",
    solid: "bg-[linear-gradient(145deg,#4ade80,#16a34a)] shadow-[0_12px_24px_rgba(22,163,74,0.3),inset_0_1px_0_rgba(255,255,255,0.5)]",
    chip: "border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.08)] text-[#15803d] hover:bg-[rgba(34,197,94,0.16)] dark:text-[#bbf7d0]",
    chipSelected: "border-[#16a34a] bg-[rgba(34,197,94,0.2)] text-[#15803d] shadow-[0_4px_12px_rgba(22,163,74,0.25)] dark:text-[#dcfce7]",
    row: "bg-[linear-gradient(90deg,rgba(34,197,94,0.19),rgba(34,197,94,0.05))] shadow-[0_6px_18px_rgba(22,163,74,0.14)]",
    bar: "bg-[#16a34a]",
  },
  orange: {
    soft: "bg-[rgba(245,158,11,0.17)] text-[#ea8a0a] dark:bg-[rgba(245,158,11,0.22)] dark:text-[#fcd34d]",
    solid: "bg-[linear-gradient(145deg,#fbbf24,#ea8a0a)] shadow-[0_12px_24px_rgba(234,138,10,0.3),inset_0_1px_0_rgba(255,255,255,0.5)]",
    chip: "border-[rgba(245,158,11,0.3)] bg-[rgba(245,158,11,0.09)] text-[#b45309] hover:bg-[rgba(245,158,11,0.18)] dark:text-[#fde68a]",
    chipSelected: "border-[#ea8a0a] bg-[rgba(245,158,11,0.22)] text-[#b45309] shadow-[0_4px_12px_rgba(234,138,10,0.25)] dark:text-[#fef3c7]",
    row: "bg-[linear-gradient(90deg,rgba(245,158,11,0.22),rgba(245,158,11,0.06))] shadow-[0_6px_18px_rgba(234,138,10,0.14)]",
    bar: "bg-[#ea8a0a]",
  },
};

export function findCategory(industry: string | null | undefined): AgentCategory | null {
  if (!industry) return null;
  const v = industry.trim().toLowerCase();
  return agentCategories.find((c) => c.label.toLowerCase() === v) ?? null;
}
