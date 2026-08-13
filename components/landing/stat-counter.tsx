"use client";

import { useEffect, useRef, useState } from "react";

interface StatCounterProps {
  target: number;
  suffix?: string;
  prefix?: string;
  label: string;
  duration?: number;
}

export function StatCounter({ target, suffix = "", prefix = "", label, duration = 1600 }: StatCounterProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);
  const started = useRef(false);
  const decimals = target % 1 !== 0 ? 1 : 0;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || started.current) return;
        started.current = true;

        const t0 = performance.now();
        const tick = (t: number) => {
          const progress = Math.min((t - t0) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setValue(Number((eased * target).toFixed(decimals)));
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.disconnect();
      },
      { threshold: 0.4 }
    );

    io.observe(el);
    return () => io.disconnect();
  }, [target, duration, decimals]);

  return (
    <div
      ref={ref}
      className="flex flex-col items-center gap-1 rounded-xl2 bg-surface px-6 py-6 text-center shadow-neu-raised-sm dark:bg-surface-dark dark:shadow-neu-raised-dark"
    >
      <span className="bg-gradient-accent bg-clip-text font-display text-3xl font-black text-transparent sm:text-4xl">
        {prefix}
        {value.toFixed(decimals)}
        {suffix}
      </span>
      <span className="text-sm font-medium text-ink-muted dark:text-ink-dark-muted">{label}</span>
    </div>
  );
}
