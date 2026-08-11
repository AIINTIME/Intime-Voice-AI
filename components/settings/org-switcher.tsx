"use client";

import { Building2, ChevronDown } from "lucide-react";
import { useSettings } from "@/lib/settings-context";

export function OrgSwitcher() {
  const { orgs, activeOrgId, setActiveOrgId } = useSettings();

  return (
    <div className="relative">
      <select
        value={activeOrgId}
        onChange={(e) => setActiveOrgId(e.target.value)}
        aria-label="Switch organization"
        className="appearance-none rounded-xl bg-base py-2 pl-8 pr-8 text-sm font-medium text-ink shadow-neu-raised-sm outline-none transition-all duration-200 ease-soft dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <Building2
        size={14}
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted"
      />
      <ChevronDown
        size={14}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted"
      />
    </div>
  );
}
