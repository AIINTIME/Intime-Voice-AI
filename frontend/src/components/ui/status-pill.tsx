import { cn } from "@/lib/utils";

type Status = "success" | "warning" | "danger" | "neutral" | "info";

const styles: Record<Status, string> = {
  success:
    "bg-status-success-bg text-status-success-text",
  warning:
    "bg-status-warning-bg text-status-warning-text",
  danger:
    "bg-status-danger-bg text-status-danger-text",
  neutral:
    "bg-ink/5 text-ink-muted",
  info: "bg-accent-blue-50 text-accent-blue-700",
};

export function StatusPill({
  status = "neutral",
  children,
  className,
}: {
  status?: Status;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
        styles[status],
        className
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          status === "success" && "bg-status-success",
          status === "warning" && "bg-status-warning",
          status === "danger" && "bg-status-danger",
          status === "info" && "bg-accent-blue-500",
          status === "neutral" && "bg-ink-muted"
        )}
      />
      {children}
    </span>
  );
}
