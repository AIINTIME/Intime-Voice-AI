"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AudioLines,
  FileText,
  MessageSquareText,
  MoreVertical,
  UserRound,
} from "lucide-react";
import { AgentOrb } from "@/features/virtual-agents/components/agent-orb";
import { CallControls } from "@/features/virtual-agents/components/call-controls";
import { BrandMark } from "@/features/virtual-agents/components/brand-mark";
import { callScript, virtualAgents, type OrbTone } from "@mock/virtual-agents/virtual-agents";
import { categoryView } from "@/features/virtual-agents/lib/category-view";
import { cn } from "@/lib/utils";
import styles from "./talk-page.module.css";

const LINE_EVERY_SECONDS = 4;

const pad = (n: number) => String(n).padStart(2, "0");
const hhmmss = (total: number) => `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** The agent's orb, with an outer glow in the orb's own colour (its accent hex). */
function CallOrb({ hex, tone, live, paused }: { hex: string; tone: OrbTone; live: boolean; paused: boolean }) {
  return (
    <div className="relative">
      <div aria-hidden="true" className="absolute inset-[-20%] rounded-full opacity-80 blur-[30px]" style={{ background: `radial-gradient(circle, ${hex}59 0%, ${hex}38 42%, ${hex}1f 57%, transparent 72%)` }} />
      <div
        data-live={live}
        data-paused={paused}
        className="relative aspect-square w-[min(42vw,40dvh,350px)] rounded-full border-[5px] border-white"
        style={{ boxShadow: `0 0 50px ${hex}57, 0 18px 46px rgba(16,45,100,0.15)` }}
      >
        <AgentOrb tone={tone} className="h-full w-full" />
      </div>
    </div>
  );
}

/** The Talk pill turns into the timer pill: it grows to the timer's width and the words cross-fade. */
const TIMER_W = 196;
const TALK_H = 52;
/** Always the same words, whichever agent it is. */
const TALK_LABEL = "Talk to Hi & Hello Agent";
const TIMER_H = 46;
const CONTROLS_H = 100; // a 64px round button, its caption, and a little air
const SLOT_GAP = 22;

/** The shared link for a virtual agent: a full-screen call page. Design only: the call is a mock, nothing is recorded or sent. */
export default function TalkPage() {
  const { id } = useParams<{ id: string }>();
  const agent = virtualAgents.find((a) => a.id === id);

  const [live, setLive] = useState(false); // the call is up: the timer runs, Mute and Pause work
  const [showCall, setShowCall] = useState(false); // the Talk pill is the timer pill and there is room for the controls
  const [controlsOpen, setControlsOpen] = useState(false); // the drops have formed the buttons
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [started, setStarted] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [talkW, setTalkW] = useState<number | null>(null);
  const talkRef = useRef<HTMLSpanElement>(null);
  const timers = useRef<number[]>([]);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(false);

  useEffect(() => {
    const el = talkRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTalkW(Math.ceil(el.offsetWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [agent?.id]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);

  useEffect(() => {
    if (!live || paused) return;
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [live, paused]);

  const shownLines = started ? Math.min(callScript.length, Math.floor(seconds / LINE_EVERY_SECONDS) + 1) : 0;
  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [shownLines, transcriptOpen]);

  if (!agent) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-[#f4f9fb] px-6 text-center">
        <p className="text-2xl font-bold text-[#0f2a3c]">This link is not valid</p>
        <p className="text-[#4a6272]">The virtual agent you are looking for could not be found.</p>
      </main>
    );
  }

  const { brand } = agent;
  const { Icon: CategoryIcon, label: categoryLabel, tile: categoryTile } = categoryView(agent.category);
  // Colours taken from the orb, so the agent's side of the chat matches it: pale tints for fills, a deeper shade for icons and text.
  const soft = (pct: number) => `color-mix(in srgb, ${agent.theme.hex} ${pct}%, white)`;
  const deep = `color-mix(in srgb, ${agent.theme.hex} 72%, #0b1b2b)`;
  const lines = callScript
    .slice(0, shownLines)
    .map((l, i) => ({ ...l, at: clock(startedAt + i * LINE_EVERY_SECONDS * 1000) }));

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  /** Talk: the pill becomes the timer, then a droplet forms under it and splits into Mute, End Call and Pause. */
  const start = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    shouldAutoScrollRef.current = true;
    setStarted(true);
    setStartedAt(Date.now());
    setSeconds(0);
    setPaused(false);
    setMuted(false);
    setLive(true);
    setShowCall(true);
    later(() => setControlsOpen(true), 380);
  };
  /** End Call: the buttons melt back into one drop, then the timer turns back into the Talk pill. */
  const end = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setLive(false);
    setPaused(false);
    setMuted(false);
    setControlsOpen(false);
    later(() => setShowCall(false), 780);
  };

  return (
    <main className={cn(styles.page, "relative flex min-h-dvh flex-col overflow-hidden bg-[linear-gradient(135deg,#eef4fb_0%,#f7fafd_45%,#eaf2fa_100%)] text-[#0f2a3c] lg:h-dvh")}>
      <header className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-10">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
          {brand.mark === "hi-hello" ? (
            // The official Hi & Hello logo is the default brand.
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" className="h-12 w-auto" />
          ) : (
            <div className="flex items-center gap-2.5">
              <BrandMark mark={brand.mark} />
              <span className="leading-none">
                <span className="block text-[26px] font-extrabold tracking-tight">{brand.name}</span>
                {brand.subName && <span className="mt-0.5 block text-sm font-medium">{brand.subName}</span>}
              </span>
            </div>
          )}
          <span aria-hidden="true" className="hidden h-9 w-px bg-[#0f2a3c]/70 sm:block" />
          <h1 className="text-[28px] font-medium leading-none tracking-tight">{agent.name}</h1>
          <span aria-hidden="true" className="hidden h-9 w-px bg-[#0f2a3c]/70 sm:block" />
          {/* Same colours and logo as the category in Agent Studio's category dropdown. */}
          <span className={cn("inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] font-normal", categoryTile)}>
            <CategoryIcon size={17} strokeWidth={2} />
            <span>{categoryLabel}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setTranscriptOpen((o) => !o)}
          aria-pressed={transcriptOpen}
          className={cn("inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-[17px] font-semibold shadow-[0_8px_22px_rgba(16,45,70,0.10)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(16,45,70,0.16)]", !transcriptOpen && "bg-white")}
          style={transcriptOpen ? { backgroundColor: soft(28), color: deep } : undefined}
        >
          <MessageSquareText size={22} strokeWidth={1.8} /> See Transcript
        </button>
      </header>

      <div
        className={cn(
          styles.stage,
          "relative z-10 grid min-h-0 w-full flex-1 gap-6 px-6 pb-6 transition-[padding-bottom] duration-700 ease-out sm:px-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)]",
          !transcriptOpen && "lg:pb-[88px]"
        )}
      >
        {/* Call: the orb straight on the page, then the Talk pill that turns into the timer, with the controls forming under it. */}
        <section className={cn(styles.callSection, !transcriptOpen && styles.callSectionCentered, "flex min-h-[560px] flex-col items-center justify-center gap-6 lg:min-h-0")}>
          <CallOrb hex={agent.theme.hex} tone={agent.theme.tone} live={live} paused={paused} />

          <div
            className="relative w-full transition-[height] duration-700 ease-out"
            style={{ height: showCall ? TIMER_H + SLOT_GAP + CONTROLS_H : TALK_H }}
          >
            <div className="absolute inset-x-0 top-0 flex justify-center">
              <div
                className={cn(
                  "relative max-w-full overflow-hidden rounded-full border bg-white transition-[width,height,box-shadow] duration-500 ease-out",
                  showCall ? "shadow-[0_6px_18px_rgba(40,80,140,0.07)]" : "shadow-[0_8px_22px_rgba(16,45,70,0.12)]",
                  talkW === null && "opacity-0"
                )}
                style={{ width: showCall ? TIMER_W : (talkW ?? undefined), height: showCall ? TIMER_H : TALK_H, borderColor: agent.theme.hex }}
              >
                <button
                  type="button"
                  onClick={start}
                  disabled={showCall}
                  aria-label={TALK_LABEL}
                  className={cn(
                    "absolute inset-0 flex items-center justify-center transition-opacity duration-300 hover:bg-[#f4faf7] disabled:hover:bg-transparent",
                    showCall ? "pointer-events-none opacity-0" : "opacity-100"
                  )}
                >
                  <span ref={talkRef} className="absolute left-1/2 top-1/2 inline-flex w-max -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 px-6 text-[17px] font-bold">
                    <AudioLines size={22} className="text-[#12a46f]" />
                    {TALK_LABEL}
                  </span>
                </button>
                <div aria-hidden={!showCall} className={cn("absolute inset-0 flex items-center justify-center gap-3.5 whitespace-nowrap transition-opacity duration-500", showCall ? "opacity-100 delay-150" : "pointer-events-none opacity-0")}>
                  <span className={cn("h-3 w-3 rounded-full bg-[#18a84a]", live && !paused && "animate-pulse")} />
                  <span className="text-[21px] font-extrabold tabular-nums">{hhmmss(seconds)}</span>
                </div>
              </div>
            </div>

            <div aria-hidden={!showCall} className="absolute inset-x-0" style={{ top: TIMER_H + SLOT_GAP }}>
              <CallControls open={controlsOpen} live={live} muted={muted} paused={paused} onMute={() => setMuted((m) => !m)} onPause={() => setPaused((p) => !p)} onEnd={end} />
            </div>
          </div>
        </section>

        {/* Transcript card: a mock conversation that fills in line by line while the call runs. */}
        <section
            aria-hidden={!transcriptOpen}
            className={cn(
              "flex min-h-[420px] flex-col overflow-hidden rounded-[26px] border border-[#e1eaf4] bg-white shadow-[0_14px_44px_rgba(40,80,140,0.10)] transition-[opacity,transform,visibility] duration-700 ease-[cubic-bezier(0.22,0.8,0.2,1)] motion-reduce:transition-none lg:min-h-0",
              transcriptOpen ? "visible translate-x-0 scale-100 opacity-100" : "pointer-events-none invisible translate-x-14 scale-[0.98] opacity-0 max-lg:hidden"
            )}
          >
            <div className="flex shrink-0 items-center gap-4 border-b border-[#e6edf5] bg-[#f1f6fc] px-7 py-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: soft(26), color: deep }}>
                <FileText size={26} strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[26px] font-extrabold leading-tight tracking-tight">Transcribe</h2>
                <p className="text-[16px] text-[#3f5870]">Live conversation transcript</p>
              </div>
              {live && (
                <span className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[17px] font-bold" style={{ backgroundColor: soft(26), color: deep }}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: agent.theme.hex }} /> Live
                </span>
              )}
              <button type="button" aria-label="More options" className="flex h-9 w-9 items-center justify-center rounded-full text-[#0f2a3c] transition-colors hover:bg-black/5">
                <MoreVertical size={22} />
              </button>
            </div>

            <div ref={listRef} className={cn(styles.transcriptScroll, "min-h-0 flex-1 space-y-6 overflow-y-auto px-7 py-6")}>
              {lines.length === 0 && <p className="mt-16 text-center text-[15px] text-[#4a6272]">The conversation will appear here once the call starts.</p>}
              {lines.map((l, i) => {
                const fromAgent = l.from === "agent";
                return fromAgent ? (
                  <div key={i} className="flex items-start gap-4">
                    <span className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: soft(26), color: deep }}>
                      <AudioLines size={28} strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="mb-1.5 text-[17px]">
                        <span className="font-extrabold">{agent.name}</span>
                        <span className="ml-2 text-[#5c7186]">· {l.at}</span>
                      </p>
                      <p className="inline-block max-w-[92%] rounded-[24px] px-6 py-3.5 text-[18px] leading-snug" style={{ backgroundColor: soft(17) }}>{l.text}</p>
                    </div>
                  </div>
                ) : (
                  <div key={i} className="flex items-start justify-end gap-4">
                    <div className="flex min-w-0 flex-1 flex-col items-end">
                      <p className="mb-1.5 text-[17px] text-[#5c7186]">{l.at}</p>
                      <p className="inline-block max-w-[92%] rounded-[24px] bg-[#e5eafb] px-6 py-3.5 text-[18px] leading-snug">{l.text}</p>
                    </div>
                    <span className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full bg-[#e6edfb] text-[#1a64f0]">
                      <UserRound size={28} strokeWidth={2} />
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
      </div>
    </main>
  );
}
