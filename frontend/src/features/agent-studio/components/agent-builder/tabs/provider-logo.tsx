"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";

/** Provider logos kept in /public/additional icon. Matched on the provider's name or id with spaces and punctuation removed, so
 *  "Smallest AI", "smallest-ai" and "smallestai" all find the same file. A provider with no file here shows its first letter. */
type Tone = "green" | "mint" | "indigo" | "orange" | "coral" | "blue" | "amber" | "violet" | "teal" | "grey" | "pink";

const LOGOS: { match: string; file: string; tone: Tone }[] = [
  { match: "openrouter", file: "OpenRouter.svg", tone: "violet" },
  { match: "openai", file: "OpenAI.svg", tone: "mint" },
  { match: "anthropic", file: "Anthropic.svg", tone: "orange" },
  { match: "claude", file: "Anthropic.svg", tone: "orange" },
  { match: "deepseek", file: "deepseek-color.svg", tone: "indigo" },
  { match: "deepgram", file: "Deepgram.svg", tone: "teal" },
  { match: "elevenlabs", file: "ElevenLabs.svg", tone: "grey" },
  { match: "cartesia", file: "Cartesia.svg", tone: "mint" },
  { match: "fishaudio", file: "Fish-Audio.svg", tone: "blue" },
  { match: "google", file: "Google.svg", tone: "blue" },
  { match: "gemini", file: "Google.svg", tone: "blue" },
  { match: "groq", file: "Groq.svg", tone: "coral" },
  { match: "inworld", file: "Inworld.png", tone: "violet" },
  { match: "sarvam", file: "Sarvam.svg", tone: "amber" },
  { match: "smallest", file: "Smallest-AI.png", tone: "teal" },
  { match: "soniox", file: "Soniox.png", tone: "blue" },
  { match: "amazon", file: "Amazon-AWS.svg", tone: "amber" },
  { match: "aws", file: "Amazon-AWS.svg", tone: "amber" },
];

/** The colours a picker takes on once a provider is chosen: the provider tile (fill, border, name colour) and the border of the model field.
 *  Written out in full so Tailwind can see every class. `green` is the neutral look used before a provider is picked. */
export const PROVIDER_TONES: Record<Tone, { tile: string; field: string }> = {
  green: { tile: "border-white bg-[linear-gradient(145deg,#f4faf7,#dcefe5)] text-ink", field: "!border-accent-violet-500/25" },
  mint: { tile: "border-[#bfe5d1] bg-[linear-gradient(145deg,#eef9f3,#d3eee0)] text-[#14382a]", field: "!border-[#bfe5d1]" },
  indigo: { tile: "border-[#b4bcf3] bg-[linear-gradient(145deg,#f0f1ff,#dadefc)] text-[#1f2a6b]", field: "!border-[#c3c9f6]" },
  orange: { tile: "border-[#ebc2a6] bg-[linear-gradient(145deg,#fcf3ec,#f6dccb)] text-[#4a2a14]", field: "!border-[#eccdb6]" },
  coral: { tile: "border-[#f5b9a3] bg-[linear-gradient(145deg,#fff3ee,#ffdccf)] text-[#5a2214]", field: "!border-[#f5c6b4]" },
  blue: { tile: "border-[#aecbf6] bg-[linear-gradient(145deg,#eef5ff,#d4e4fd)] text-[#163a6b]", field: "!border-[#bcd4f8]" },
  amber: { tile: "border-[#f0d58f] bg-[linear-gradient(145deg,#fffaea,#fbeab9)] text-[#4d3a0a]", field: "!border-[#f2dca0]" },
  violet: { tile: "border-[#c6b4f0] bg-[linear-gradient(145deg,#f5f0ff,#e3d9fb)] text-[#33206b]", field: "!border-[#d2c4f4]" },
  teal: { tile: "border-[#9fdcd0] bg-[linear-gradient(145deg,#eefaf8,#c9efe8)] text-[#0e3d37]", field: "!border-[#b2e4da]" },
  grey: { tile: "border-[#c9c9cf] bg-[linear-gradient(145deg,#f7f7f8,#e3e3e6)] text-[#25252b]", field: "!border-[#d3d3d8]" },
  pink: { tile: "border-[#eab2dc] bg-[linear-gradient(145deg,#fff0fa,#f8d9f0)] text-[#5a1b4a]", field: "!border-[#efc3e4]" },
};

/** Tone for a provider: its brand colour when known, otherwise the neutral green. */
export function providerTone(nameOrId: string | undefined): (typeof PROVIDER_TONES)[Tone] {
  if (!nameOrId) return PROVIDER_TONES.green;
  const key = nameOrId.toLowerCase().replace(/[^a-z0-9]/g, "");
  const hit = LOGOS.find((l) => key.includes(l.match));
  return PROVIDER_TONES[hit?.tone ?? "green"];
}

export function providerLogoFile(nameOrId: string): string | null {
  const key = nameOrId.toLowerCase().replace(/[^a-z0-9]/g, "");
  return LOGOS.find((l) => key.includes(l.match))?.file ?? null;
}

export function ProviderLogo({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  const file = providerLogoFile(name);
  if (!file) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
        className={cn("flex shrink-0 items-center justify-center rounded-full bg-accent-violet-500/15 font-bold uppercase text-accent-violet-600", className)}
      >
        {name.trim().charAt(0) || "?"}
      </span>
    );
  }
  return (
    <Image
      src={`/additional%20icon/${encodeURIComponent(file)}`}
      alt=""
      width={size}
      height={size}
      unoptimized
      style={{ width: size, height: size }}
      className={cn("shrink-0 object-contain", className)}
    />
  );
}
