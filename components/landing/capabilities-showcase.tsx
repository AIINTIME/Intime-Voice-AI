"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  PhoneOutgoing,
  Webhook,
  UserCheck,
  GitBranch,
  Languages,
  MessageSquare,
  Network,
  Building2,
  ShieldCheck,
  Repeat,
  Users,
  CheckCircle2,
  Zap,
  PhoneCall,
  Globe,
  Mic,
  Cpu,
  TrendingUp,
  Lock,
  Database,
  ArrowRight,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Capability {
  title: string;
  description: string;
  /** Short caption typed out under the spotlight animation. */
  tagline: string;
  icon: LucideIcon;
  /** 3-step mini process this capability walks through, animated in the spotlight. */
  steps: LucideIcon[];
}

const CAPABILITIES: Capability[] = [
  {
    title: "Bulk Calling at Scale",
    description: "Launch thousands of concurrent outbound calls without dropping quality.",
    tagline: "Thousands of calls. Zero quality loss.",
    icon: PhoneOutgoing,
    steps: [Users, PhoneOutgoing, CheckCircle2],
  },
  {
    title: "Custom API Triggers",
    description: "Kick off calls or workflows from any external event via webhooks.",
    tagline: "Any event, instantly triggers a call.",
    icon: Webhook,
    steps: [Webhook, Zap, PhoneOutgoing],
  },
  {
    title: "Human-in-the-Loop",
    description: "Route edge cases to a live agent mid-call without losing context.",
    tagline: "Seamless handoff to a live agent.",
    icon: UserCheck,
    steps: [PhoneCall, UserCheck, MessageSquare],
  },
  {
    title: "Workflow Integration",
    description: "Plug directly into your CRM, helpdesk, and internal tools.",
    tagline: "Plugs straight into your existing stack.",
    icon: GitBranch,
    steps: [GitBranch, Database, CheckCircle2],
  },
  {
    title: "Multilingual",
    description: "Converse naturally across dozens of languages and dialects.",
    tagline: "Fluent across dozens of languages.",
    icon: Languages,
    steps: [MessageSquare, Languages, Globe],
  },
  {
    title: "Natural Conversations",
    description: "Human-like turn-taking and tone, not a stiff IVR script.",
    tagline: "Feels human, not like an IVR.",
    icon: MessageSquare,
    steps: [Mic, MessageSquare, UserCheck],
  },
  {
    title: "Connect Any Model",
    description: "Bring your own LLM or swap providers without rebuilding agents.",
    tagline: "Bring your own LLM, anytime.",
    icon: Network,
    steps: [Network, Cpu, CheckCircle2],
  },
  {
    title: "Enterprise Plans",
    description: "SLAs, dedicated support, and volume pricing built for scale.",
    tagline: "SLAs and support built for scale.",
    icon: Building2,
    steps: [Building2, ShieldCheck, TrendingUp],
  },
  {
    title: "100% Data Privacy",
    description: "Your call data stays yours — no training on customer conversations.",
    tagline: "Your call data stays yours. Always.",
    icon: ShieldCheck,
    steps: [Lock, ShieldCheck, Database],
  },
  {
    title: "Model Switching",
    description: "Fail over or A/B test between models with zero downtime.",
    tagline: "Swap models with zero downtime.",
    icon: Repeat,
    steps: [Repeat, Cpu, Zap],
  },
];

const ROTATE_MS = 5000;

function Typewriter({
  text,
  runId,
  reducedMotion,
  className,
}: {
  text: string;
  runId: number;
  reducedMotion: boolean;
  className?: string;
}) {
  if (reducedMotion) {
    return <p className={cn(className, "text-center")}>{text}</p>;
  }

  const duration = Math.min(Math.max(text.length * 45, 500), 1400);

  return (
    <p
      key={`type-${runId}`}
      style={
        {
          "--type-w": `${text.length}ch`,
          animationDuration: `${duration}ms`,
          animationTimingFunction: `steps(${text.length}, end)`,
        } as CSSProperties
      }
      className={cn(
        className,
        "mx-auto max-w-full overflow-hidden whitespace-nowrap text-center animate-typewriter"
      )}
    >
      {text}
    </p>
  );
}

function ProcessSteps({
  steps,
  runId,
  reducedMotion,
}: {
  steps: LucideIcon[];
  runId: number;
  reducedMotion: boolean;
}) {
  return (
    <div
      key={reducedMotion ? undefined : `steps-${runId}`}
      className="flex items-center gap-1.5"
      aria-hidden="true"
    >
      {steps.map((StepIcon, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <div
            style={!reducedMotion ? { animationDelay: `${i * 160}ms` } : undefined}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-full border border-accent-teal-500/30 bg-accent-teal-50/80 text-accent-teal-600 backdrop-blur-sm dark:border-accent-teal-400/25 dark:bg-accent-teal-400/10 dark:text-accent-teal-300",
              !reducedMotion && "opacity-0 animate-step-pop"
            )}
          >
            <StepIcon className="h-4 w-4" strokeWidth={1.75} />
          </div>
          {i < steps.length - 1 && (
            <ArrowRight
              style={!reducedMotion ? { animationDelay: `${i * 160 + 120}ms` } : undefined}
              className={cn(
                "h-4 w-4 shrink-0 text-accent-teal-500/50 dark:text-accent-teal-400/40",
                !reducedMotion && "opacity-0 animate-step-arrow"
              )}
              strokeWidth={2}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function CapabilitiesShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [runId, setRunId] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setRunId((r) => r + 1);
  }, [activeIndex]);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setActiveIndex((i) => (i + 1) % CAPABILITIES.length);
    }, ROTATE_MS);
    return () => clearInterval(id);
  }, [paused, activeIndex]);

  const resume = () => {
    setPaused(false);
    setRunId((r) => r + 1);
  };

  const jumpTo = (index: number) => {
    setActiveIndex(index);
    // Clicking an item focuses the button, which onFocusCapture pauses.
    // Resume here so a click doesn't stall the timer forever.
    setPaused(false);
  };

  const active = CAPABILITIES[activeIndex];
  const ActiveIcon = active.icon;

  return (
    <section
      ref={sectionRef}
      className="relative flex min-h-screen w-full flex-col overflow-x-hidden px-6 py-6 sm:py-8"
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) resume();
      }}
    >
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)] dark:bg-grid-pattern-faint-dark" />

      <div className="relative mx-auto flex h-full w-full max-w-6xl flex-col gap-4">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-sm dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Capabilities
          </p>
          <h2 className="font-display text-xl font-semibold text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-2xl dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Everything VoiceOps gives you out of the box
          </h2>
        </div>

        {/* Desktop / tablet: 5/12 spotlight + 7/12 list */}
        <div className="hidden min-h-0 flex-1 grid-cols-12 gap-6 md:grid">
          {/* Spotlight panel */}
          <div className="col-span-5 min-h-0">
            <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/90 p-8 shadow-glass backdrop-blur-md dark:border-white/10 dark:bg-surface-dark/95 dark:shadow-glass-dark">
              <span className="absolute right-8 top-8 rounded-full bg-black/5 px-2.5 py-1 text-xs font-medium tabular-nums text-ink-muted backdrop-blur-sm dark:bg-white/10 dark:text-ink-dark-muted">
                {activeIndex + 1} / {CAPABILITIES.length}
              </span>
              <span aria-live="polite" className="sr-only">
                {active.title}
              </span>

              <div className="flex flex-1 flex-col items-center justify-center gap-8">
                <div className="relative flex h-24 w-24 items-center justify-center">
                  {!reducedMotion && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-2xl bg-accent-teal-400 animate-icon-ping"
                    />
                  )}
                  <div
                    key={reducedMotion ? undefined : `icon-${runId}`}
                    className={cn(
                      "relative flex h-24 w-24 items-center justify-center rounded-2xl bg-accent-teal-50/80 text-accent-teal-600 backdrop-blur-sm dark:bg-accent-teal-400/15 dark:text-accent-teal-300",
                      !reducedMotion && "animate-icon-pop"
                    )}
                  >
                    <ActiveIcon
                      className={cn("h-12 w-12", !reducedMotion && "animate-icon-breathe")}
                      strokeWidth={1.75}
                    />
                  </div>
                </div>

                <div className="flex w-full justify-center">
                  <ProcessSteps steps={active.steps} runId={runId} reducedMotion={reducedMotion} />
                </div>

                <Typewriter
                  text={active.tagline}
                  runId={runId}
                  reducedMotion={reducedMotion}
                  className="text-sm font-medium text-ink-muted dark:text-ink-dark-muted"
                />
              </div>

              {/* Progress bar */}
              <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                {!reducedMotion && (
                  <div
                    key={runId}
                    className={cn(
                      "h-full rounded-full bg-accent-teal-500 animate-progress-fill",
                      paused && "[animation-play-state:paused]"
                    )}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Feature list */}
          <div className="col-span-7 flex min-h-0 flex-col gap-2 overflow-y-auto pr-1 scrollbar-none">
            {CAPABILITIES.map((item, index) => {
              const Icon = item.icon;
              const isActive = index === activeIndex;
              return (
                <button
                  key={item.title}
                  type="button"
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => jumpTo(index)}
                  className={cn(
                    "flex h-16 items-center gap-4 rounded-xl border-2 px-4 text-left backdrop-blur-sm transition-colors duration-250 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue-500 focus-visible:ring-offset-2",
                    isActive
                      ? "border-accent-blue-500 bg-[linear-gradient(135deg,#1E3A8A_0%,#4E30B0_100%)]"
                      : "border-transparent bg-white/80 hover:bg-white/95 dark:bg-surface-dark/70 dark:hover:bg-surface-dark/90"
                  )}
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                    {isActive && !reducedMotion && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-lg bg-accent-blue-400 animate-icon-ping"
                      />
                    )}
                    <span
                      className={cn(
                        "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-250 ease-in-out",
                        isActive
                          ? "bg-accent-blue-500 text-white"
                          : "bg-black/5 text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4.5 w-4.5",
                          isActive && !reducedMotion && "animate-icon-breathe"
                        )}
                        strokeWidth={1.75}
                      />
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span
                      className={cn(
                        "truncate text-sm font-semibold transition-colors duration-250 ease-in-out",
                        isActive ? "text-white" : "text-ink dark:text-ink-dark"
                      )}
                    >
                      {item.title}
                    </span>
                    <span
                      className={cn(
                        "truncate text-xs transition-colors duration-250 ease-in-out",
                        isActive ? "text-white/70" : "text-ink-muted dark:text-ink-dark-muted"
                      )}
                    >
                      {item.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile: spotlight on top, chip row below */}
        <div className="flex flex-col gap-5 md:hidden">
          <div className="relative flex h-[420px] flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/90 p-6 shadow-glass backdrop-blur-md dark:border-white/10 dark:bg-surface-dark/95 dark:shadow-glass-dark">
            <span className="absolute right-6 top-6 rounded-full bg-black/5 px-2.5 py-1 text-xs font-medium tabular-nums text-ink-muted backdrop-blur-sm dark:bg-white/10 dark:text-ink-dark-muted">
              {activeIndex + 1} / {CAPABILITIES.length}
            </span>
            <span aria-live="polite" className="sr-only">
              {active.title}
            </span>

            <div className="flex flex-1 flex-col items-center justify-center gap-7">
              <div className="relative flex h-20 w-20 items-center justify-center">
                {!reducedMotion && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-2xl bg-accent-teal-400 animate-icon-ping"
                  />
                )}
                <div
                  key={reducedMotion ? undefined : `icon-m-${runId}`}
                  className={cn(
                    "relative flex h-20 w-20 items-center justify-center rounded-2xl bg-accent-teal-50/80 text-accent-teal-600 backdrop-blur-sm dark:bg-accent-teal-400/15 dark:text-accent-teal-300",
                    !reducedMotion && "animate-icon-pop"
                  )}
                >
                  <ActiveIcon
                    className={cn("h-10 w-10", !reducedMotion && "animate-icon-breathe")}
                    strokeWidth={1.75}
                  />
                </div>
              </div>

              <div className="flex w-full justify-center">
                <ProcessSteps steps={active.steps} runId={runId} reducedMotion={reducedMotion} />
              </div>

              <Typewriter
                text={active.tagline}
                runId={runId}
                reducedMotion={reducedMotion}
                className="text-sm font-medium text-ink-muted dark:text-ink-dark-muted"
              />
            </div>

            <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              {!reducedMotion && (
                <div
                  key={runId}
                  className={cn(
                    "h-full rounded-full bg-accent-teal-500 animate-progress-fill",
                    paused && "[animation-play-state:paused]"
                  )}
                />
              )}
            </div>
          </div>

          <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2 scrollbar-none [mask-image:linear-gradient(to_right,transparent,black_4%,black_92%,transparent)]">
            {CAPABILITIES.map((item, index) => {
              const Icon = item.icon;
              const isActive = index === activeIndex;
              return (
                <button
                  key={item.title}
                  type="button"
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => jumpTo(index)}
                  className={cn(
                    "flex shrink-0 snap-start items-center gap-2 rounded-full border-2 px-4 py-2.5 text-sm font-medium backdrop-blur-sm transition-colors duration-250 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue-500 focus-visible:ring-offset-2",
                    isActive
                      ? "border-accent-blue-500 bg-[linear-gradient(135deg,#1E3A8A_0%,#4E30B0_100%)] text-white"
                      : "border-white/60 bg-white/80 text-ink-muted dark:border-white/10 dark:bg-surface-dark/70 dark:text-ink-dark-muted"
                  )}
                >
                  <span className="relative flex h-6 w-6 items-center justify-center">
                    {isActive && !reducedMotion && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-md bg-accent-blue-400 animate-icon-ping"
                      />
                    )}
                    <span
                      className={cn(
                        "relative flex h-6 w-6 items-center justify-center rounded-md",
                        isActive
                          ? "bg-accent-blue-500 text-white"
                          : "bg-black/5 text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-3.5 w-3.5",
                          isActive && !reducedMotion && "animate-icon-breathe"
                        )}
                        strokeWidth={1.75}
                      />
                    </span>
                  </span>
                  {item.title}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
