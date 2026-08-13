"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { AudioLines, Pause, Play } from "lucide-react";
import {
  siAnthropic,
  siCalendly,
  siGithub,
  siGooglecalendar,
  siHubspot,
  siMailchimp,
  siN8n,
  siNotion,
  siShopify,
  siStripe,
  siWhatsapp,
  siZapier,
  siZendesk,
  siZoho,
} from "simple-icons";
import { cn } from "@/lib/utils";

/**
 * Brand marks not shipped in simple-icons (removed upstream for
 * trademark reasons). Path data + hex sourced from each brand's
 * official logo guidelines, drawn on a 24x24 viewBox to match
 * the simple-icons set above.
 */
const CUSTOM_BRAND_ICONS = {
  salesforce: {
    title: "Salesforce",
    hex: "00A1E0",
    path: "M9.965 6.478c.752-.784 1.797-1.271 2.953-1.271 1.536 0 2.875.858 3.59 2.134a4.315 4.315 0 0 1 1.767-.375c2.401 0 4.348 1.966 4.348 4.392 0 2.427-1.947 4.393-4.348 4.393-.293 0-.579-.03-.856-.086a3.152 3.152 0 0 1-2.762 1.634c-.499 0-.97-.117-1.39-.323a3.61 3.61 0 0 1-3.375 2.316 3.61 3.61 0 0 1-3.34-2.24 3.156 3.156 0 0 1-.652.068c-1.75 0-3.169-1.43-3.169-3.194 0-1.183.634-2.215 1.577-2.767a3.665 3.665 0 0 1-.303-1.462c0-2.03 1.643-3.674 3.67-3.674.982 0 1.874.388 2.53 1.02z",
  },
  openai: {
    title: "OpenAI",
    hex: "412991",
    path: "M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062l-4.832 2.786a4.504 4.504 0 0 1-6.148-1.641zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.677l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.896zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.795.795 0 0 0-.785 0l-5.843 3.369V6.897a.068.068 0 0 1 .028-.061l4.83-2.787a4.494 4.494 0 0 1 6.685 4.66zm-12.64 4.16l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.494 4.494 0 0 1 7.375-3.453l-.142.08-4.778 2.758a.795.795 0 0 0-.393.681zm1.097-2.365l2.598-1.499 2.604 1.499v2.997l-2.599 1.5-2.603-1.5z",
  },
  excel: {
    title: "Microsoft Excel",
    hex: "217346",
    path: "M11.83 2.373 3.372 4.058A1.194 1.194 0 0 0 2.4 5.231v13.538c0 .567.407 1.052.972 1.173l8.458 1.685c.674.09 1.294-.464 1.294-1.174V3.547c0-.71-.62-1.264-1.294-1.174zM8.66 14.813l-1.42-2.813 1.42-2.813-1.222-.02-.85 1.877-.85-1.877-1.222.02L5.94 12l-1.424 2.813 1.222.02.86-1.897.86 1.897zM14.4 4.8h7.2v14.4h-7.2v-2.4h5.4v-2.4h-5.4v-1.8h5.4v-2.4h-5.4V8.4h5.4V6h-5.4z",
  },
  slack: {
    title: "Slack",
    hex: "4A154B",
    path: "M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z",
  },
} as const;

type ToolBadge = {
  title: string;
  hex: string;
  path: string;
};

/**
 * Bolna.ai's mark is a waveform of vertical bars (not a single-path glyph),
 * fetched directly from their production /logos/logo-white.svg. Rendered as
 * its own component so it can reuse the real bar coordinates on a 24x18 grid.
 */
const BOLNA_BAR_HEIGHTS = [
  4, 6, 4, 5, 8, 8, 9, 12, 9, 9, 9, 7, 7, 7, 11, 8, 8, 9, 9, 6, 7, 5, 9, 6,
];

function BolnaIcon({ className }: { className?: string }) {
  const barWidth = 24 / BOLNA_BAR_HEIGHTS.length;
  return (
    <svg viewBox="0 0 24 18" className={className} aria-hidden="true">
      {BOLNA_BAR_HEIGHTS.map((h, i) => (
        <rect
          key={i}
          x={i * barWidth + barWidth * 0.2}
          y={9 - h / 2}
          width={barWidth * 0.6}
          height={h}
          rx={barWidth * 0.3}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

const TOOL_STACK: ToolBadge[] = [
  CUSTOM_BRAND_ICONS.salesforce,
  siZapier,
  siN8n,
  CUSTOM_BRAND_ICONS.openai,
  siAnthropic,
  CUSTOM_BRAND_ICONS.excel,
  siMailchimp,
  siZoho,
];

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
    <section className="relative w-full overflow-hidden px-6 pb-20 pt-2 sm:pb-28 sm:pt-3">
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)] dark:bg-grid-pattern-faint-dark" />

      <div className="relative mx-auto flex w-full max-w-7xl flex-col items-center gap-5 px-6">
        <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-sm dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Integrations
          </p>
          <h2 className="font-display text-2xl font-semibold text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-3xl dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Seamless Integrations
          </h2>
        </div>
      </div>

      <div className="relative mx-auto mt-14 flex w-full max-w-7xl flex-col rounded-[2rem] border border-white/60 bg-white/90 p-6 shadow-glass backdrop-blur-md dark:border-white/10 dark:bg-surface-dark/95 dark:shadow-glass-dark sm:p-10 lg:p-16">
        <img
          src="/robo.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 right-4 h-20 w-20 rounded-xl object-cover sm:h-28 sm:w-28 lg:h-36 lg:w-36"
        />

        <Link
          href="/dashboard"
          className="absolute right-6 top-6 rounded-full bg-accent-teal-500 px-6 py-3 text-sm font-semibold text-white transition-colors duration-200 ease-soft hover:bg-accent-teal-600 sm:right-10 sm:top-10 lg:right-16 lg:top-16"
        >
          View all Integrations
        </Link>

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
            <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
              {TOOL_STACK.map((tool) => (
                <span
                  key={tool.title}
                  className="group flex items-center gap-2 rounded-full border border-black/10 bg-black/5 px-3.5 py-1.5 text-xs font-medium text-ink-muted backdrop-blur-sm transition-colors duration-300 hover:border-black/20 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-ink-dark-muted dark:hover:border-white/30 dark:hover:bg-white"
                  style={{ "--brand": `#${tool.hex}` } as CSSProperties}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5 shrink-0 fill-black/60 transition-colors duration-300 group-hover:fill-[var(--brand)] dark:fill-white/70"
                    aria-hidden="true"
                  >
                    <path d={tool.path} />
                  </svg>
                  <span className="transition-colors duration-300 group-hover:text-black dark:group-hover:text-black">
                    {tool.title}
                  </span>
                </span>
              ))}
              <span className="group flex items-center gap-2 rounded-full border border-black/10 bg-black/5 px-3.5 py-1.5 text-xs font-medium text-ink-muted backdrop-blur-sm transition-colors duration-300 hover:border-black/20 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-ink-dark-muted dark:hover:border-white/30 dark:hover:bg-white">
                <BolnaIcon className="h-3.5 w-3.5 shrink-0 text-black/60 transition-colors duration-300 group-hover:text-[#4640DE] dark:text-white/70" />
                <span className="transition-colors duration-300 group-hover:text-black dark:group-hover:text-black">
                  Bolna.ai
                </span>
              </span>
            </div>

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
