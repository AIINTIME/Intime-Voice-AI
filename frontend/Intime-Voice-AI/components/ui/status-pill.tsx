import { cn } from "@/lib/utils";

type Status = "success" | "warning" | "danger" | "neutral" | "info";

const styles: Record<Status, string> = {
  success:
    "bg-status-success-bg text-status-success-text dark:border dark:border-status-success/20 dark:bg-status-success/[0.12] dark:text-status-success dark:backdrop-blur-sm",
  warning:
    "bg-status-warning-bg text-status-warning-text dark:border dark:border-status-warning/20 dark:bg-status-warning/[0.12] dark:text-status-warning dark:backdrop-blur-sm",
  danger:
    "bg-status-danger-bg text-status-danger-text dark:border dark:border-status-danger/20 dark:bg-status-danger/[0.12] dark:text-status-danger dark:backdrop-blur-sm",
  neutral:
    "bg-ink/5 text-ink-muted dark:border dark:border-white/10 dark:bg-white/[0.06] dark:text-ink-dark-muted dark:backdrop-blur-sm",
  info: "bg-accent-blue-50 text-accent-blue-700 dark:border dark:border-accent-blue-400/20 dark:bg-accent-blue-500/[0.12] dark:text-accent-blue-300 dark:backdrop-blur-sm",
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
