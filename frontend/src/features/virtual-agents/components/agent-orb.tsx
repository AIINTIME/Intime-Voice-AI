"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import type { OrbTone } from "@mock/virtual-agents/virtual-agents";
import { cn } from "@/lib/utils";
import { orbTextureUrl, registerOrb } from "./orb-renderer";

// The colour behind each texture while it loads (the same values the website uses).
const TONE_BG: Record<OrbTone, string> = {
  sunrise: "#b5843e",
  forest: "#3e6454",
  aurora: "#cf94cc",
  ember: "#e46a3c",
  garnet: "#773834",
  meadow: "#9ebf8d",
  lagoon: "#2fc9a8",
};

/** The website's agent orb: a matte colour gradient with film grain that drifts and swirls slowly. Size it with `className`. */
export function AgentOrb({ tone, className, children }: { tone: OrbTone; className?: string; children?: React.ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas ? registerOrb(canvas, tone) : undefined;
  }, [tone]);

  return (
    <span
      aria-hidden="true"
      className={cn("va-agent-orb", className)}
      style={{ "--va-bg": TONE_BG[tone], "--va-tex": `url(${orbTextureUrl(tone)})` } as CSSProperties}
    >
      <canvas ref={canvasRef} className="va-agent-orb-live" />
      {children}
    </span>
  );
}
