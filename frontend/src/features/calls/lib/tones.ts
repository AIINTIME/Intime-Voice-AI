// Colours for avatars and tag/label chips, shared by the Calls pages.
export const PALETTE = {
  blue: {
    avatar: "bg-accent-blue-500/10 text-accent-blue-600 dark:text-accent-blue-300",
    chip: "border-accent-blue-500/30 bg-accent-blue-500/[0.12] text-accent-blue-700 dark:text-accent-blue-300",
  },
  violet: {
    avatar: "bg-accent-violet-500/10 text-accent-violet-600 dark:text-accent-violet-300",
    chip: "border-accent-violet-500/30 bg-accent-violet-500/[0.12] text-accent-violet-700 dark:text-accent-violet-300",
  },
  pink: {
    avatar: "bg-[#ec4899]/10 text-[#db2777] dark:text-[#f9a8d4]",
    chip: "border-[#ec4899]/30 bg-[#ec4899]/[0.12] text-[#be185d] dark:text-[#f9a8d4]",
  },
  green: {
    avatar: "bg-status-success-bg text-status-success-text dark:bg-status-success/[0.15] dark:text-status-success",
    chip: "border-status-success/30 bg-status-success-bg text-status-success-text dark:bg-status-success/[0.15] dark:text-status-success",
  },
  amber: {
    avatar: "bg-[#f59e0b]/[0.12] text-[#b45309] dark:text-[#fcd34d]",
    chip: "border-[#f59e0b]/[0.35] bg-[#f59e0b]/[0.15] text-[#b45309] dark:text-[#fcd34d]",
  },
  red: {
    avatar: "bg-[#ef4444]/10 text-[#dc2626] dark:text-[#fca5a5]",
    chip: "border-[#ef4444]/30 bg-[#ef4444]/[0.12] text-[#dc2626] dark:text-[#fca5a5]",
  },
  teal: {
    avatar: "bg-accent-teal-500/[0.12] text-accent-teal-700 dark:text-accent-teal-300",
    chip: "border-accent-teal-500/30 bg-accent-teal-500/[0.12] text-accent-teal-700 dark:text-accent-teal-300",
  },
} as const;

export type Tone = keyof typeof PALETTE;
const TONE_ORDER: Tone[] = ["blue", "violet", "pink", "green", "amber", "red", "teal"];

// Familiar tag names keep a fixed colour; anything else gets a stable colour from its text.
const KNOWN_TAG_TONES: Record<string, Tone> = {
  vip: "blue",
  sales: "green",
  "follow-up": "teal",
  followup: "teal",
  billing: "violet",
  support: "red",
  technical: "amber",
  marketing: "pink",
  lead: "violet",
  customer: "green",
};

export function hashTone(text: string): Tone {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONE_ORDER[h % TONE_ORDER.length];
}

export const avatarTone = (name: string) => PALETTE[hashTone(name)].avatar;
export const tagTone = (tag: string) => PALETTE[KNOWN_TAG_TONES[tag.trim().toLowerCase()] ?? hashTone(tag.toLowerCase())].chip;

