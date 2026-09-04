import { LogoCarousel } from "@/features/landing/components/logo-carousel";
import { StatCounter } from "@/features/landing/components/stat-counter";

const STATS = [
  { target: 10000, suffix: "+", label: "Calls Automated Monthly" },
  { target: 50, suffix: "+", label: "Businesses Onboarded" },
  { target: 15, suffix: "+", label: "Languages Supported" },
  { target: 99.9, suffix: "%", label: "Platform Uptime" },
];

export function TrustedSection() {
  return (
    <section className="relative w-full overflow-hidden py-20">
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)] dark:bg-grid-pattern-faint-dark" />

      <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center gap-12 px-6">
        <p className="rounded-full px-4 py-1.5 text-sm font-semibold uppercase tracking-[0.2em] text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
          Trusted by teams and institutions
        </p>

        <LogoCarousel />

        <div className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4">
          {STATS.map((stat) => (
            <StatCounter key={stat.label} {...stat} />
          ))}
        </div>
      </div>
    </section>
  );
}
