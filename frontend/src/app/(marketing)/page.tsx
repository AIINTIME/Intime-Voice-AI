import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { LandingNavbar } from "@/features/landing/components/navbar";
import { HeroPhrases } from "@/features/landing/components/hero-phrases";
import { LandingBackground } from "@/features/landing/components/landing-background";
import { TrustedSection } from "@/features/landing/components/trusted-section";
import { ComparativeStudy } from "@/features/landing/components/comparative-study";
import { AgentTemplates } from "@/features/landing/components/agent-templates";
import { CapabilitiesShowcase } from "@/features/landing/components/capabilities-showcase";
import { IntegrationsOrbit } from "@/features/landing/components/integrations-orbit";
import { LandingFooter } from "@/features/landing/components/footer";
import { Preloader } from "@/features/landing/components/preloader/preloader";

function getCapabilityVideoCount() {
  const vidDir = path.join(process.cwd(), "public", "vid");
  try {
    const files = fs.readdirSync(vidDir);
    const numbers = files
      .map((f) => f.match(/^(\d+)\.mp4$/i)?.[1])
      .filter((n): n is string => Boolean(n))
      .map(Number);
    return numbers.length ? Math.max(...numbers) : 0;
  } catch {
    return 0;
  }
}

export default function LandingPage() {
  const capabilityVideoCount = getCapabilityVideoCount();
  return (
    <>
    <Preloader />

    {/* Gradient waves background, fixed behind every section on the page */}
    <LandingBackground />

    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden">
      {/* Grid backdrop */}
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg dark:bg-grid-pattern-faint-dark" />

      <LandingNavbar />

      <div className="relative z-10 mx-6 flex w-full max-w-5xl flex-col items-center gap-6 px-6 py-16 text-center sm:py-20 dark:rounded-[2.5rem] dark:bg-base-dark/45 dark:shadow-glass-dark dark:backdrop-blur-md">
        <span className="font-display text-[2.25rem] font-semibold uppercase tracking-tight text-accent-violet-600 [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_14px_rgba(255,255,255,0.6))] dark:text-accent-violet-300 dark:[filter:drop-shadow(0_1px_3px_rgba(0,0,0,0.9))_drop-shadow(0_0_14px_rgba(0,0,0,0.6))] xs:text-[2.75rem] sm:text-[3.9rem] md:text-[4.8rem] lg:text-[6.075rem]">
          Omni Bound
        </span>

        <HeroPhrases />

        <p className="max-w-xl text-base !text-black [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-lg dark:!text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
          Power and automate business calls
          <br />
          with human-like, multilingual intelligence at zero lag
        </p>

        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <Link
            href="/dashboard"
            className="rounded-xl bg-gradient-accent px-7 py-3 text-sm font-semibold text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:shadow-neu-raised active:shadow-neu-pressed dark:shadow-none dark:hover:shadow-none"
          >
            Get Started
          </Link>
          <Link
            href="#about"
            className="rounded-xl border border-ink/15 bg-white/40 px-7 py-3 text-sm font-semibold text-black shadow-neu-raised-sm backdrop-blur-md transition-all duration-200 ease-soft hover:shadow-neu-raised active:shadow-neu-pressed dark:border-white/15 dark:bg-white/5 dark:text-ink-dark dark:shadow-neu-raised-dark dark:hover:shadow-neu-raised-dark dark:active:shadow-neu-pressed-dark"
          >
            About Us
          </Link>
        </div>
      </div>
    </main>

    <TrustedSection />
    <ComparativeStudy />
    <AgentTemplates />
    <CapabilitiesShowcase videoCount={capabilityVideoCount} />
    <IntegrationsOrbit />
    <LandingFooter />
    </>
  );
}
