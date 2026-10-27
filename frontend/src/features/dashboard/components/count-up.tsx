"use client";

import { useEffect, useState } from "react";

// Animates the numeric part of a display string ("12,480", "₹ 28.4L", "68.2%") from 0 to its value.
const PATTERN = /^(\D*)([\d,]*\.?\d+)(.*)$/;

export function CountUp({ value, duration = 1100 }: { value: string; duration?: number }) {
  const match = PATTERN.exec(value);
  const hasNumber = match !== null;
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!hasNumber) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setProgress(1));
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setProgress(1 - Math.pow(1 - t, 4)); // easeOutQuart
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, hasNumber]);

  if (!match) return <>{value}</>;
  const [, prefix, num, suffix] = match;
  const target = parseFloat(num.replace(/,/g, ""));
  const decimals = num.includes(".") ? num.split(".")[1].length : 0;
  const shown = (target * progress).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <>
      {prefix}
      {shown}
      {suffix}
    </>
  );
}
