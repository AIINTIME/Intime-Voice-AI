"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { AudioLines, Pause, Play } from "lucide-react";
import {
  siCalendly,
  siGithub,
  siGooglecalendar,
  siHubspot,
  siNotion,
  siShopify,
  siStripe,
  siWhatsapp,
  siZapier,
  siZendesk,
} from "simple-icons";
import { cn } from "@/lib/utils";

const INTEGRATIONS = [
  siZapier,
  siHubspot,
  siStripe,
  siNotion,
  siGithub,
  siGooglecalendar,
  siWhatsapp,
  siZendesk,
  siShopify,
  siCalendly,
];

const ORBIT_PRESETS = {
  base: { orbit: 230, icon: 38, radius: 88 },
  sm: { orbit: 300, icon: 46, radius: 116 },
  lg: { orbit: 380, icon: 56, radius: 148 },
} as const;
const DURATION_MS = 28000;

export function IntegrationsOrbit() {
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [breakpoint, setBreakpoint] = useState<keyof typeof ORBIT_PRESETS>("base");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const mqSm = window.matchMedia("(min-width: 640px)");
    const mqLg = window.matchMedia("(min-width: 1024px)");
    const update = () => setBreakpoint(mqLg.matches ? "lg" : mqSm.matches ? "sm" : "base");
    update();
    mqSm.addEventListener("change", update);
    mqLg.addEventListener("change", update);
    return () => {
      mqSm.removeEventListener("change", update);
      mqLg.removeEventListener("change", update);
    };
  }, []);

  const { orbit: ORBIT_SIZE, icon: ICON_SIZE, radius: RADIUS } = ORBIT_PRESETS[breakpoint];
  const spinning = !reducedMotion && !paused;

  return (
    <section className="relative w-full overflow-hidden px-6 py-20 sm:py-28">
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)] dark:bg-grid-pattern-faint-dark" />

      <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-14 rounded-[2rem] border border-white/60 bg-white/90 p-6 shadow-glass backdrop-blur-md dark:border-white/10 dark:bg-surface-dark/95 dark:shadow-glass-dark sm:p-10 lg:p-16">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-bold text-ink dark:text-ink-dark sm:text-3xl">
            Seamless Integrations
          </h2>
          <Link
            href="/dashboard"
            className="rounded-full bg-accent-teal-500 px-6 py-3 text-sm font-semibold text-white transition-colors duration-200 ease-soft hover:bg-accent-teal-600"
          >
            View all Integrations
          </Link>
        </div>

        <div className="grid grid-cols-1 items-center gap-16 lg:grid-cols-2">
          {/* Orbit */}
          <div
            className="relative mx-auto shrink-0"
            style={{ height: ORBIT_SIZE, width: ORBIT_SIZE }}
          >
            <div className="absolute inset-0 rounded-full border border-black/15 dark:border-white/15" />

            {/* Center brand mark */}
            <div className="absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full border border-black/10 bg-[radial-gradient(circle_at_30%_25%,#182238_0%,#05060A_70%)] shadow-lg dark:border-white/10 sm:h-24 sm:w-24 sm:gap-1.5 lg:h-28 lg:w-28">
              <AudioLines className="h-5 w-5 text-accent-teal-400 sm:h-7 sm:w-7 lg:h-8 lg:w-8" strokeWidth={1.75} />
              <span className="hidden text-[10px] font-bold uppercase tracking-widest text-white sm:block">
                Omni Bound
              </span>
            </div>

            {/* Layer that carries every icon's fixed position around the ring */}
            <div
              className={cn(
                "absolute inset-0",
                !reducedMotion && "animate-orbit-spin",
                !spinning && "[animation-play-state:paused]"
              )}
            >
              {INTEGRATIONS.map((icon, i) => {
                const angle = (360 / INTEGRATIONS.length) * i;
                const delay = -((angle / 360) * DURATION_MS);
                return (
                  <div
                    key={icon.slug}
                    className="absolute left-1/2 top-1/2"
                    style={{
                      width: ICON_SIZE,
                      height: ICON_SIZE,
                      marginLeft: -ICON_SIZE / 2,
                      marginTop: -ICON_SIZE / 2,
                      transform: `rotate(${angle}deg) translate(${RADIUS}px)`,
                    }}
                  >
                    {/* Counter-spins at the same rate so the icon itself stays upright while its position still orbits */}
                    <div
                      className={cn(
                        "h-full w-full",
                        !reducedMotion && "animate-orbit-counter-spin",
                        !spinning && "[animation-play-state:paused]"
                      )}
                      style={
                        !reducedMotion ? { animationDelay: `${delay}ms` } : undefined
                      }
                    >
                      <div
                        className="group flex h-full w-full items-center justify-center rounded-xl border border-black/10 bg-black/5 backdrop-blur-sm transition-colors duration-300 hover:border-black/20 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:hover:border-white/30 dark:hover:bg-white"
                        style={{ "--brand": `#${icon.hex}` } as CSSProperties}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="h-6 w-6 fill-black/60 transition-colors duration-300 group-hover:fill-[var(--brand)] dark:fill-white/70"
                          aria-hidden="true"
                        >
                          <path d={icon.path} />
                        </svg>
                        <span className="sr-only">{icon.title}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pause / resume control */}
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Resume integrations animation" : "Pause integrations animation"}
              aria-pressed={paused}
              className="absolute -bottom-2 left-1/2 z-20 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-lg border border-black/10 bg-white text-black shadow-md transition-transform duration-200 ease-soft hover:scale-105 dark:border-white/10"
            >
              {paused ? (
                <Play className="h-4 w-4" strokeWidth={2} />
              ) : (
                <Pause className="h-4 w-4" strokeWidth={2} />
              )}
            </button>
          </div>

          {/* Copy */}
          <div className="flex flex-col gap-5 text-center lg:text-left">
            <h3 className="font-display text-3xl font-bold text-ink dark:text-ink-dark sm:text-4xl lg:text-5xl">
              Effortlessly Integrate with Your Tool Stack
            </h3>
            <p className="text-base leading-relaxed text-ink-muted dark:text-ink-dark-muted sm:text-lg">
              VoiceOps works hand-in-hand with the platforms you already run
              on. Plug it straight into your CRM, support desk, and
              scheduling tools, and scale without friction.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
