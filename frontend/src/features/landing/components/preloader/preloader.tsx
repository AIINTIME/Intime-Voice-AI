"use client";

import { useEffect, useState } from "react";
import Strands from "@/features/landing/components/preloader/strands";

const MIN_DURATION_MS = 1800;
const MAX_DURATION_MS = 4500;
const FADE_MS = 700;

export function Preloader() {
  const [progress, setProgress] = useState(0);
  const [fading, setFading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";

    let raf = 0;
    let loaded = document.readyState === "complete";
    const onLoad = () => {
      loaded = true;
    };
    window.addEventListener("load", onLoad);

    const start = performance.now();
    const timeouts: number[] = [];
    const finish = () => {
      setProgress(100);
      timeouts.push(window.setTimeout(() => setFading(true), 200));
      timeouts.push(
        window.setTimeout(() => {
          setDone(true);
          document.body.style.overflow = "";
        }, 200 + FADE_MS)
      );
    };

    const tick = (t: number) => {
      const elapsed = t - start;
      const capped = loaded ? 100 : 92;
      const pct = Math.min((elapsed / MIN_DURATION_MS) * 100, capped);
      setProgress(pct);

      if ((loaded && elapsed >= MIN_DURATION_MS) || elapsed >= MAX_DURATION_MS) {
        finish();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      timeouts.forEach((id) => window.clearTimeout(id));
      window.removeEventListener("load", onLoad);
      document.body.style.overflow = "";
    };
  }, []);

  if (done) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-8 bg-black transition-opacity ease-soft"
      style={{ opacity: fading ? 0 : 1, transitionDuration: `${FADE_MS}ms` }}
      aria-hidden={fading}
    >
      <div className="relative h-[38vh] w-full max-w-3xl sm:h-[46vh]">
        <Strands
          colors={["#3B9EFF", "#7C5CFC", "#14B8A6"]}
          count={3}
          speed={0.5}
          amplitude={1.8}
          waviness={1.4}
          thickness={0.4}
          glow={1.1}
          taper={2}
          spread={1.6}
          intensity={0.45}
          saturation={1.2}
          opacity={0.85}
          scale={1.2}
        />
      </div>

      <div className="flex flex-col items-center gap-3 px-6 text-center">
        <h1 className="font-display text-4xl font-black tracking-tight text-white sm:text-6xl">
          Omni Bound
        </h1>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-white/50">
          A Product of Intime
        </p>
      </div>

      <div className="h-1 w-56 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-accent transition-[width] duration-150 ease-linear"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
