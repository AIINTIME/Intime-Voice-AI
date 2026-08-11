"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { organizations, type IndustryType, type Organization } from "@/lib/mock-data";

interface SettingsContextValue {
  orgs: Organization[];
  activeOrgId: string;
  activeOrg: Organization;
  setActiveOrgId: (id: string) => void;
  setActiveOrgIndustry: (industry: IndustryType) => void;
  bannerVisible: boolean;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [orgs, setOrgs] = useState<Organization[]>(organizations);
  const [activeOrgId, setActiveOrgId] = useState(organizations[0].id);

  const activeOrg = useMemo(
    () => orgs.find((o) => o.id === activeOrgId) ?? orgs[0],
    [orgs, activeOrgId]
  );

  const setActiveOrgIndustry = (industry: IndustryType) => {
    setOrgs((prev) =>
      prev.map((o) => (o.id === activeOrgId ? { ...o, industryType: industry } : o))
    );
  };

  const value: SettingsContextValue = {
    orgs,
    activeOrgId,
    activeOrg,
    setActiveOrgId,
    setActiveOrgIndustry,
    bannerVisible: !!activeOrg.industryType,
  };

  return (
    <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}
