import { Bot, Bug, CreditCard, Lightbulb, Tag, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryLabel, priorityLabel, statusLabel, type TicketCategory, type TicketPriority, type TicketStatus } from "@mock/support/support";

/** Fill and text per status and priority. The dot colour follows the text. Same colours as the Super Admin app, so a ticket looks the same on both sides. */
export const STATUS_TONE: Record<TicketStatus, string> = {
  open: "bg-[#FBE1E1] text-[#B42318]",
  "in-progress": "bg-[#E1ECFD] text-[#2F6FD6]",
  "waiting-on-client": "bg-[#FDF1D6] text-[#9A5B00]",
  resolved: "bg-[#DFF4E8] text-[#1B7A47]",
  closed: "bg-[#ECEEF1] text-[#5B6470]",
};

export const PRIORITY_TONE: Record<TicketPriority, string> = {
  urgent: "bg-[#B42318] text-white",
  high: "bg-[#FBE1E1] text-[#B42318]",
  medium: "bg-[#FDF1D6] text-[#9A5B00]",
  low: "bg-[#E1ECFD] text-[#2F6FD6]",
};

/** One colour and one icon per category. The hues stay away from the status and priority colours, so a category is never mistaken for either. */
export const CATEGORY_TONE: Record<TicketCategory, string> = {
  bug: "bg-[#FBE4F1] text-[#A8246B]",
  billing: "bg-[#D9F2F0] text-[#0F766E]",
  "feature-request": "bg-[#EBDDFB] text-[#6B3FC2]",
  "agent-quality": "bg-[#FDE3C8] text-[#B25A0A]",
  general: "bg-[#E4EAF0] text-[#44546A]",
};
const CATEGORY_ICON: Record<TicketCategory, LucideIcon> = { bug: Bug, billing: CreditCard, "feature-request": Lightbulb, "agent-quality": Bot, general: Tag };

/** The API returns plain text, so a word this screen does not know yet is shown as it is, in a neutral colour. */
const NEUTRAL_TONE = "bg-[#ECEEF1] text-[#5B6470]";

const PILL = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[12.5px] font-semibold";

function Dot() {
  return <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />;
}

export function TicketStatusPill({ status }: { status: string }) {
  return (
    <span className={cn(PILL, STATUS_TONE[status as TicketStatus] ?? NEUTRAL_TONE)}>
      <Dot />
      {statusLabel[status as TicketStatus] ?? status}
    </span>
  );
}

export function TicketPriorityPill({ priority }: { priority: string }) {
  return (
    <span className={cn(PILL, PRIORITY_TONE[priority as TicketPriority] ?? NEUTRAL_TONE)}>
      <Dot />
      {priorityLabel[priority as TicketPriority] ?? priority}
    </span>
  );
}

export function TicketCategoryPill({ category }: { category: string }) {
  const known = category in CATEGORY_TONE;
  const Icon = known ? CATEGORY_ICON[category as TicketCategory] : Tag;
  return (
    <span className={cn(PILL, known ? CATEGORY_TONE[category as TicketCategory] : NEUTRAL_TONE)}>
      <Icon size={13} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
      {categoryLabel[category as TicketCategory] ?? category}
    </span>
  );
}

const AVATAR_TONE = ["bg-[#DCE7F7] text-[#2F5FA8]", "bg-[#D6F0E0] text-[#1B7A47]", "bg-[#FDE3C8] text-[#B25A0A]", "bg-[#EBDDFB] text-[#6B3FC2]"];

/** Round initials for a person. The colour comes from the name, so it stays the same every time. */
export function Initials({ name, size = 30 }: { name: string; size?: number }) {
  const letters = name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const tone = AVATAR_TONE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONE.length];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full text-[11px] font-bold", tone)} style={{ width: size, height: size }} aria-hidden="true">
      {letters || "?"}
    </span>
  );
}