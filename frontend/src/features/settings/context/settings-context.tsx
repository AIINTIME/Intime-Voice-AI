"use client";

import { createContext, useContext, useState } from "react";
import { organizations, type IndustryType, type Organization } from "@/features/settings/data/settings";

interface SettingsContextValue {
  activeOrg: Organization;
  setActiveOrgIndustry: (industry: IndustryType) => void;
  bannerVisible: boolean;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [activeOrg, setActiveOrg] = useState<Organization>(organizations[0]);

  const setActiveOrgIndustry = (industry: IndustryType) => {
    setActiveOrg((prev) => ({ ...prev, industryType: industry }));
  };

  const value: SettingsContextValue = {
    activeOrg,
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
