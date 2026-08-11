import Link from "next/link";
import { Mic, ArrowRight } from "lucide-react";
import { Waveform } from "@/components/landing/waveform";

export default function LandingPage() {
  return (
    <main className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-base">
      {/* Ambient gradient blobs */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-hero" />
      <div className="pointer-events-none absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-accent-blue-300/40 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-1/4 h-80 w-80 rounded-full bg-accent-violet-300/40 blur-3xl" />

      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center gap-8 rounded-3xl border border-white/50 bg-white/60 px-10 py-14 text-center shadow-glass backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-accent shadow-neu-raised-sm">
            <Mic size={20} className="text-white" />
          </div>
          <span className="font-display text-2xl font-bold tracking-tight text-ink">
            Intime Voice AI
          </span>
        </div>

        <div className="flex flex-col gap-4">
          <h1 className="font-display text-4xl font-black leading-tight text-ink sm:text-5xl">
            Every call, every agent,
            <br />
            <span className="bg-gradient-accent bg-clip-text text-transparent">
              one command center.
            </span>
          </h1>
          <p className="mx-auto max-w-lg text-base text-ink-muted">
            Intime Voice AI is your team&apos;s owned control plane for AI voice
            agents — monitor live calls, build and evaluate agents, and stay
            audit-ready, without a white-label vendor in the way.
          </p>
        </div>

        <Waveform />

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dashboard"
            className="group inline-flex items-center gap-2 rounded-xl bg-gradient-accent px-6 py-3 text-sm font-semibold text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:shadow-neu-raised hover:brightness-105 active:scale-[0.97]"
          >
            Get Started
            <ArrowRight
              size={16}
              className="transition-transform duration-200 ease-soft group-hover:translate-x-0.5"
            />
          </Link>
          <button className="inline-flex items-center gap-2 rounded-xl border border-white/60 bg-white/50 px-6 py-3 text-sm font-semibold text-accent-violet-600 backdrop-blur-md transition-all duration-200 ease-soft hover:bg-white/80 active:scale-[0.97]">
            Learn More
          </button>
        </div>
      </div>
    </main>
  );
}
