// Usage page mock data (design only, no backend). LLMs are metered in tokens; STT and TTS in minutes.

export type UsageKind = "llm" | "stt" | "tts";
export type UsageUnit = "tokens" | "minutes";

export interface UsageProvider {
  id: string;
  name: string;
  /** Models or voices metered under this provider. */
  detail: string;
  /** Logo file in public/additional icon, as a site path. */
  logo: string;
  used: number;
  /** Monthly allocation in the section's unit. */
  allocation: number;
}

export interface UsageSection {
  kind: UsageKind;
  label: string;
  unit: UsageUnit;
  unitLabel: string;
  blurb: string;
  providers: UsageProvider[];
}

export interface UsageTenant {
  id: string;
  name: string;
  initials: string;
  company: string;
  agents: number;
  status: "Active" | "Paused";
}

export const usageMonths = ["September", "October", "November"] as const;

export const usageTenants: UsageTenant[] = [
  { id: "t1", name: "Aarav Menon", initials: "AM", company: "Sample Retail Co", agents: 12, status: "Active" },
  { id: "t2", name: "Priya Nair", initials: "PN", company: "Northwind Finance", agents: 7, status: "Active" },
  { id: "t3", name: "Rohan Das", initials: "RD", company: "Meridian Health", agents: 4, status: "Paused" },
];

export const usageSections: UsageSection[] = [
  {
    kind: "llm",
    label: "LLM",
    unit: "tokens",
    unitLabel: "tokens",
    blurb: "Tokens consumed by language models this month.",
    providers: [
      { id: "openai", name: "OpenAI", detail: "GPT-4o, GPT-4o mini", logo: "/additional icon/OpenAI.svg", used: 320000, allocation: 1000000 },
      { id: "google", name: "Google", detail: "Gemini 2.5 Flash", logo: "/additional icon/Google.svg", used: 187500, allocation: 750000 },
      { id: "anthropic", name: "Anthropic", detail: "Claude Sonnet 5, Haiku 4.5, Opus 5", logo: "/additional icon/Anthropic.svg", used: 125000, allocation: 500000 },
      { id: "groq", name: "Groq", detail: "GPT-OSS 120B, GPT-OSS 20B", logo: "/additional icon/Groq.svg", used: 96400, allocation: 400000 },
      { id: "openrouter", name: "OpenRouter", detail: "Routed models", logo: "/additional icon/OpenRouter.svg", used: 41200, allocation: 250000 },
    ],
  },
  {
    kind: "stt",
    label: "STT",
    unit: "minutes",
    unitLabel: "min",
    blurb: "Speech-to-text minutes transcribed this month.",
    providers: [
      { id: "sarvam-stt", name: "Sarvam", detail: "Saaras v3", logo: "/additional icon/Sarvam.svg", used: 1320, allocation: 3000 },
      { id: "openai-stt", name: "OpenAI", detail: "GPT-4o Transcribe, Mini Transcribe, Whisper", logo: "/additional icon/OpenAI.svg", used: 1840, allocation: 4000 },
      { id: "google-stt", name: "Google", detail: "Google STT", logo: "/additional icon/Google.svg", used: 1620, allocation: 4000 },
      { id: "inworld-stt", name: "Inworld", detail: "STT 1", logo: "/additional icon/Inworld.png", used: 410, allocation: 1500 },
      { id: "deepgram-stt", name: "Deepgram", detail: "Nova-3", logo: "/additional icon/Deepgram.svg", used: 4180, allocation: 6000 },
      { id: "cartesia-stt", name: "Cartesia", detail: "Ink-Whisper, Ink-2", logo: "/additional icon/Cartesia.svg", used: 760, allocation: 2500 },
      { id: "elevenlabs-stt", name: "ElevenLabs", detail: "Scribe", logo: "/additional icon/ElevenLabs.svg", used: 980, allocation: 3000 },
      { id: "smallest-stt", name: "Smallest AI", detail: "Pulse", logo: "/additional icon/Smallest-AI.png", used: 290, allocation: 1200 },
      { id: "soniox-stt", name: "Soniox", detail: "Realtime STT", logo: "/additional icon/Soniox.png", used: 530, allocation: 2000 },
    ],
  },
  {
    kind: "tts",
    label: "TTS",
    unit: "minutes",
    unitLabel: "min",
    blurb: "Text-to-speech minutes synthesised this month.",
    providers: [
      { id: "openai-tts", name: "OpenAI", detail: "TTS, TTS HD, GPT-4o mini TTS", logo: "/additional icon/OpenAI.svg", used: 1210, allocation: 3000 },
      { id: "elevenlabs-tts", name: "ElevenLabs", detail: "Multilingual, v3 Conversational, v4 Turbo", logo: "/additional icon/ElevenLabs.svg", used: 3240, allocation: 5000 },
      { id: "cartesia-tts", name: "Cartesia", detail: "Sonic", logo: "/additional icon/Cartesia.svg", used: 1410, allocation: 3500 },
      { id: "inworld-tts", name: "Inworld", detail: "TTS 1.5 Max, TTS 2", logo: "/additional icon/Inworld.png", used: 520, allocation: 2000 },
      { id: "google-tts", name: "Google", detail: "Google TTS", logo: "/additional icon/Google.svg", used: 760, allocation: 2500 },
      { id: "deepgram-tts", name: "Deepgram", detail: "Aura", logo: "/additional icon/Deepgram.svg", used: 890, allocation: 2500 },
      { id: "sarvam-tts", name: "Sarvam", detail: "Bulbul v3, Bulbul v4 Flash", logo: "/additional icon/Sarvam.svg", used: 1580, allocation: 3000 },
      { id: "fish-tts", name: "Fish Audio", detail: "S2.1 Pro", logo: "/additional icon/Fish-Audio.svg", used: 340, allocation: 1500 },
      { id: "soniox-tts", name: "Soniox", detail: "Soniox TTS", logo: "/additional icon/Soniox.png", used: 210, allocation: 1200 },
    ],
  },
];
