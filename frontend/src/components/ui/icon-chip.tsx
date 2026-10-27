import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function IconChip({
  icon: Icon,
  className,
  size = 20,
}: {
  icon: LucideIcon;
  className?: string;
  size?: number;
}) {
  return (
    <div
      className={cn(
        "glass-tile flex h-11 w-11 items-center justify-center rounded-[14px]",
        className
      )}
    >
      <Icon size={size} strokeWidth={2} />
    </div>
  );
}
