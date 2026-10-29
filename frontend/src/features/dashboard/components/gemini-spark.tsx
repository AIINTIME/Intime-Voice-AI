"use client";

import { useEffect, useId, useState } from "react";

// Curved four-point star (the "Gemini" sparkle) centred on (cx, cy) with radius r.
const star = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r}C${cx + 0.12 * r} ${cy - 0.45 * r} ${cx + 0.45 * r} ${cy - 0.12 * r} ${cx + r} ${cy}` +
  `C${cx + 0.45 * r} ${cy + 0.12 * r} ${cx + 0.12 * r} ${cy + 0.45 * r} ${cx} ${cy + r}` +
  `C${cx - 0.12 * r} ${cy + 0.45 * r} ${cx - 0.45 * r} ${cy + 0.12 * r} ${cx - r} ${cy}` +
  `C${cx - 0.45 * r} ${cy - 0.12 * r} ${cx - 0.12 * r} ${cy - 0.45 * r} ${cx} ${cy - r}Z`;

/**
 * Animated AI spark: the main star pulses and turns while its gradient slowly shifts colour,
 * and two small stars twinkle in and out. Motion lives in dashboard.css so it respects
 * prefers-reduced-motion; the gradient drift is skipped for reduced-motion users.
 */
export function GeminiSpark({ size = 30 }: { size?: number }) {
  const id = useId();
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches));
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <svg className="gemini-spark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={id} gradientUnits="objectBoundingBox" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="0.5" stopColor="#8b5cf6" />
          <stop offset="0.8" stopColor="#ec6a9a" />
          <stop offset="1" stopColor="#3b82f6" />
          {!reduce && (
            <animateTransform attributeName="gradientTransform" type="rotate" from="0 0.5 0.5" to="360 0.5 0.5" dur="5s" repeatCount="indefinite" />
          )}
        </linearGradient>
      </defs>
      <path className="gs-main" d={star(15, 17, 11)} fill={`url(#${id})`} />
      <path className="gs-pop gs-a" d={star(26, 7, 4.6)} fill={`url(#${id})`} />
      <path className="gs-pop gs-b" d={star(6.5, 6.5, 3.2)} fill={`url(#${id})`} />
    </svg>
  );
}
