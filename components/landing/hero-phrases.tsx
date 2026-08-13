"use client";

import { useEffect, useState } from "react";

const PHRASES = ["One Platform", "To Orchestrate", "All Calls & Leads"];

const HOLD_MS = 1800;
const FADE_MS = 400;

export function HeroPhrases() {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const fadeOut = setTimeout(() => setVisible(false), HOLD_MS);
    const next = setTimeout(() => {
      setIndex((i) => (i + 1) % PHRASES.length);
      setVisible(true);
    }, HOLD_MS + FADE_MS);

    return () => {
      clearTimeout(fadeOut);
      clearTimeout(next);
    };
  }, [index]);

  return (
    <h1
      className="whitespace-nowrap font-display text-[1.2rem] font-black leading-tight text-ink transition-opacity ease-soft [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_14px_rgba(255,255,255,0.6))] dark:text-ink-dark dark:[filter:drop-shadow(0_1px_3px_rgba(0,0,0,0.9))_drop-shadow(0_0_14px_rgba(0,0,0,0.6))] xs:text-[1.5rem] sm:text-[2.8125rem] md:text-[3.375rem] lg:text-[4.5rem]"
      style={{
        opacity: visible ? 1 : 0,
        transitionDuration: `${FADE_MS}ms`,
      }}
    >
      <span className="bg-gradient-accent bg-clip-text text-transparent">
        {PHRASES[index]}
      </span>
    </h1>
  );
}
