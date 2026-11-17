import type { ReactNode } from "react";

export interface SettingsTableColumn {
  key: string;
  label: string;
  width: string;
  align?: "left" | "right";
}

export function SettingsTable({
  columns,
  children,
}: {
  columns: SettingsTableColumn[];
  children: ReactNode;
}) {
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-white/90 backdrop-blur dark:bg-[#141E19]/95">
          <tr className="text-left text-xs text-ink-muted dark:text-ink-dark-muted">
            {columns.map((col) => (
              <th
                key={col.key}
                style={{ width: col.width }}
                className={`pb-2.5 pr-4 pt-1 font-medium ${col.align === "right" ? "text-right" : "text-left"}`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function SettingsTableRow({ children }: { children: ReactNode }) {
  return (
    <tr className="border-t border-ink/10 transition-colors duration-150 hover:bg-accent-deepblue-50/50 dark:border-white/10 dark:hover:bg-white/5">
      {children}
    </tr>
  );
}

export function SettingsTableCell({
  children,
  muted,
  align,
  className,
}: {
  children: ReactNode;
  muted?: boolean;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <td
      className={`truncate py-2.5 pr-4 ${muted ? "text-ink-muted dark:text-ink-dark-muted" : "text-ink dark:text-ink-dark"} ${align === "right" ? "text-right" : ""} ${className ?? ""}`}
    >
      {children}
    </td>
  );
}
