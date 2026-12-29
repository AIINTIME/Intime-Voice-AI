import { PhoneIncoming, PhoneOutgoing } from "lucide-react";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { findCategory, tintStyles } from "@mock/agent-studio/categories";
import { cn } from "@/lib/utils";

/** The icon in front of an agent's name in both tabs of the Recycle bin view: the same one the agent list shows. */
export function AgentBinAvatar({ agent }: { agent: AgentRecord }) {
  const category = findCategory(agent.industry);
  const Icon = category?.icon ?? (agent.type === "inbound" ? PhoneIncoming : PhoneOutgoing);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[14px] border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-transform duration-200 group-hover/card:scale-110 motion-reduce:transition-none motion-reduce:group-hover/card:scale-100",
        category ? tintStyles[category.tint].soft : "bg-ink/[0.06] text-ink-muted"
      )}
    >
      <Icon size={20} />
    </span>
  );
}
