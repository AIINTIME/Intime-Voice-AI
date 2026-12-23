// Create Virtual Agent form mock options (design only, no backend).
import type { BrandMarkKey, OrbTone, VirtualAgentIconKey } from "./virtual-agents";

export interface BrandOption {
  value: string;
  label: string;
  mark: BrandMarkKey;
}

export const brandOptions: BrandOption[] = [
  { value: "hi-hello", label: "Hi & Hello", mark: "hi-hello" },
  { value: "aurevia", label: "Aurevia Tech", mark: "aurevia" },
  { value: "intime", label: "INTIME", mark: "intime" },
  { value: "excentra", label: "Excentra Studio", mark: "excentra" },
  { value: "taxmedha", label: "TaxMedha AI", mark: "taxmedha" },
];

/** The six website orb colour sets, with each card's accent colour. */
export const themeOptions: { tone: OrbTone; name: string; hex: string }[] = [
  { tone: "sunrise", name: "Sunrise", hex: "#FF8000" },
  { tone: "forest", name: "Forest", hex: "#08C429" },
  { tone: "meadow", name: "Meadow", hex: "#00AFBF" },
  { tone: "ember", name: "Ember", hex: "#F0501E" },
  { tone: "aurora", name: "Aurora", hex: "#9525FF" },
  { tone: "garnet", name: "Garnet", hex: "#E0392F" },
  { tone: "lagoon", name: "Lagoon", hex: "#1FC8C0" },
];

export const iconOptions: { key: VirtualAgentIconKey; label: string; tile: { bg: string; fg: string } }[] = [
  { key: "headset", label: "Sales", tile: { bg: "#dff1fb", fg: "#1479b8" } },
  { key: "calendar", label: "Booking", tile: { bg: "#fde4ee", fg: "#c0245f" } },
  { key: "support", label: "Support", tile: { bg: "#dcf5e6", fg: "#16934f" } },
  { key: "team", label: "Team", tile: { bg: "#fdecd9", fg: "#c26a10" } },
  { key: "document", label: "Documents", tile: { bg: "#ece5fb", fg: "#6b3fd0" } },
];
