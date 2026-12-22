"use client";

import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { Mic, MicOff, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { createTestCallToken } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

type CallStatus = "idle" | "connecting" | "waiting" | "live" | "ended" | "error";
type ButtonPhase = "idle" | "lift" | "split" | "done" | "swap";

/** Heights of the sound-wave bars beside the orb, outer edge first. Colours run from blue (outer) to green (next to the orb). */
const BAR_HEIGHTS = [4, 8, 14, 22, 32, 44, 56];

function VoiceBars({ active, side }: { active: boolean; side: "left" | "right" }) {
  const bars = side === "left" ? BAR_HEIGHTS : [...BAR_HEIGHTS].reverse();
  return (
    <div aria-hidden="true" className="flex h-16 items-center gap-[5px]">
      {bars.map((h, i) => {
        const rank = side === "left" ? i : bars.length - 1 - i; // 0 = outer edge
        const hue = 208 - (rank / (BAR_HEIGHTS.length - 1)) * 68; // blue to green
        return (
          <span
            key={i}
            data-active={active}
            className="voice-bar w-[3px] rounded-full"
            style={{
              height: h,
              background: `linear-gradient(180deg,hsl(${hue + 8} 85% 58%),hsl(${hue - 6} 80% 52%))`,
              ["--i" as string]: i,
            }}
          />
        );
      })}
    </div>
  );
}

/** Real-time VOICE test of the agent's published configuration — joins a real LiveKit room over
 *  WebRTC (no phone number, no SIP leg anywhere) that the same production worker
 *  (app/livekit/worker.py) is dispatched into, so this runs the exact STT/LLM/TTS/interruption/
 *  noise-cancellation pipeline a real call would. See backend app/routers/agents.py::
 *  create_test_call_token for the token/dispatch side. */
export function VoiceTestPanel({ agentId }: { agentId: string }) {
  const t = useT();
  const [status, setStatus] = useState<CallStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const roomRef = useRef<Room | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function startCall() {
    setError(null);
    setElapsedSec(0); // a second call starts from 00:00 instead of carrying on from the last one
    setStatus("connecting");
    try {
      const { url, token, echoCancellation } = await createTestCallToken(agentId);
      const room = new Room();
      roomRef.current = room;

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach();
          audioElRef.current = el;
          el.autoplay = true;
          document.body.appendChild(el);
          setStatus("live");
        }
      });
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setAgentSpeaking(speakers.some((p) => p.identity.startsWith("agent") || !p.isLocal));
      });
      room.on(RoomEvent.Disconnected, () => {
        setStatus((s) => (s === "error" ? s : "ended"));
      });

      await room.connect(url, token);
      setStatus("waiting");
      // Echo Cancellation (Enhancements section) applies to this browser microphone only. Absent = the browser default.
      await room.localParticipant.setMicrophoneEnabled(
        true,
        typeof echoCancellation === "boolean" ? { echoCancellation } : undefined,
      );

      timerRef.current = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    } catch {
      setStatus("error");
      setError(t("agentStudio.builder.testAgent.voiceFailed", "Couldn't connect — check your microphone permissions and try again."));
    }
  }

  function endCall() {
    roomRef.current?.disconnect();
    roomRef.current = null;
  }

  function toggleMic() {
    const room = roomRef.current;
    if (!room) return;
    const next = !micMuted;
    room.localParticipant.setMicrophoneEnabled(!next);
    setMicMuted(next);
  }

  useEffect(() => {
    return () => {
      roomRef.current?.disconnect();
      audioElRef.current?.remove();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (status === "ended" || status === "error") {
      if (timerRef.current) clearInterval(timerRef.current);
      audioElRef.current?.remove();
    }
  }, [status]);

  const mm = Math.floor(elapsedSec / 60).toString().padStart(2, "0");
  const ss = (elapsedSec % 60).toString().padStart(2, "0");

  const inCall = status === "connecting" || status === "waiting" || status === "live";

  // Each text block keeps the wording it had while it folds away, so it does not change under the animation:
  // the headline keeps the last idle/ended/error status, the call line keeps the last in-call status.
  const restingRef = useRef<CallStatus>("idle");
  const callRef = useRef<CallStatus>("connecting");
  useEffect(() => {
    if (inCall) callRef.current = status;
    else restingRef.current = status;
  });
  // eslint-disable-next-line react-hooks/refs -- read only to keep the old wording visible during the closing animation
  const restingStatus = inCall ? restingRef.current : status;
  // eslint-disable-next-line react-hooks/refs -- same, for the call line
  const callStatus = inCall ? status : callRef.current;

  // The button animation is a short timeline, driven only by whether a call is running (it never touches the call itself):
  //   starting: idle > lift (the pill rises) > split (a drop leaves it as Mute, the pill narrows) > done (the real buttons show)
  //   ending:   done > swap (back to liquid) > lift (the drop melts back in) > idle
  const [phase, setPhase] = useState<ButtonPhase>("idle");
  const phaseRef = useRef<ButtonPhase>("idle");
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cur = phaseRef.current;
    const steps: [ButtonPhase, number][] = [];
    if (inCall) {
      const from = cur === "idle" ? 0 : cur === "lift" ? 1 : cur === "split" || cur === "swap" ? 2 : 3;
      if (from < 1) steps.push(["lift", 0]);
      if (from < 2) steps.push(["split", 380]);
      if (from < 3) steps.push(["done", 750]);
    } else if (cur === "done") {
      steps.push(["swap", 0], ["lift", 120], ["idle", 650]);
    } else if (cur === "split" || cur === "swap") {
      steps.push(["lift", 0], ["idle", 650]);
    } else if (cur === "lift") {
      steps.push(["idle", 600]);
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 0;
    for (const [next, wait] of steps) {
      at += reduced ? 0 : wait;
      timers.push(
        setTimeout(() => {
          phaseRef.current = next;
          setPhase(next);
        }, at)
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [inCall]);
  const lifted = phase !== "idle";
  const startOn = phase === "idle";
  const liquidOn = phase === "lift" || phase === "split" || phase === "swap";
  const splitPose = phase === "split" || phase === "done" || phase === "swap";
  const callOn = phase === "done";

  return (
    <div
      className="relative flex flex-1 flex-col items-center justify-center gap-3 overflow-hidden rounded-b-[22px] px-6 pb-9 pt-6 max-sm:rounded-b-none"
      style={{ background: "linear-gradient(180deg,#f2f8ff 0%,#edf8f6 55%,#f3fbe9 100%)" }}
    >
      {/* Soft colour washes in the corners and a pair of waves along the bottom edge. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-16 h-56 w-56 rounded-full"
        style={{ background: "radial-gradient(circle at 35% 40%,rgba(190,240,120,0.55),rgba(110,220,200,0.25) 55%,transparent 72%)" }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-24 h-52 w-52 rounded-full"
        style={{ background: "radial-gradient(circle,rgba(70,150,255,0.18),transparent 70%)" }}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 400 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full"
      >
        <defs>
          <linearGradient id="voice-wave-a" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1e6ff0" stopOpacity="0.30" />
            <stop offset="55%" stopColor="#19b5e8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#a6e84a" stopOpacity="0.40" />
          </linearGradient>
          <linearGradient id="voice-wave-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#19b5e8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#5fd96a" stopOpacity="0.42" />
          </linearGradient>
        </defs>
        <path d="M0 62 C70 28 130 28 200 58 S330 92 400 48 L400 120 L0 120 Z" fill="url(#voice-wave-a)" />
        <path d="M0 88 C80 62 150 70 215 88 S340 108 400 80 L400 120 L0 120 Z" fill="url(#voice-wave-b)" />
      </svg>


      {/* The orb sits on a frosted glass blob with a sound-wave on each side. While a call runs the bars move and rings spread out from the orb. */}
      <div className="relative z-10 flex items-center justify-center gap-3">
        <VoiceBars active={inCall} side="left" />
        <div className="relative flex h-32 w-32 items-center justify-center [@media(max-height:760px)]:h-28 [@media(max-height:760px)]:w-28">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-[44%_56%_52%_48%/52%_44%_56%_48%] border border-white/80 bg-white/55 shadow-[0_18px_40px_rgba(30,111,240,0.16)] backdrop-blur-md"
          />
          <span aria-hidden="true" data-active={inCall} className="voice-ring absolute inset-[28px] rounded-full border-2 border-[#19b5e8]/50" />
          <span aria-hidden="true" data-active={inCall} className="voice-ring absolute inset-[28px] rounded-full border-2 border-[#3ddc97]/50 [animation-delay:1s]" />
          <div
            className={cn(
              "relative flex h-[84px] w-[84px] items-center justify-center rounded-full [@media(max-height:760px)]:h-[72px] [@media(max-height:760px)]:w-[72px] border-4 border-white/80 text-white shadow-[0_10px_30px_rgba(30,140,240,0.40)] transition-transform duration-300",
              agentSpeaking && status === "live" && "scale-110"
            )}
            style={{ background: "linear-gradient(140deg,#1e6ff0 0%,#19b5e8 42%,#3ddc97 78%,#c4ee4a 100%)" }}
          >
            <Phone size={34} strokeWidth={2.2} />
          </div>
        </div>
        <VoiceBars active={inCall} side="right" />
      </div>

      {/* Before and after a call: headline and hint. When the call starts they fade up and fold away, which lifts the button toward the orb. */}
      <div
        aria-hidden={inCall}
        className={cn(
          "relative z-10 grid w-full transition-[grid-template-rows,opacity,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          inCall ? "grid-rows-[0fr] -translate-y-3 opacity-0" : "grid-rows-[1fr] opacity-100 delay-150"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pt-3 text-center">
            <p className="mx-auto max-w-[270px] font-display text-[22px] font-bold leading-tight text-[#0f2a5c]">
              {restingStatus === "idle" && t("agentStudio.builder.testAgent.voiceIdle", "Start a voice conversation with this agent")}
              {restingStatus === "ended" && t("agentStudio.builder.testAgent.voiceEnded", "Call ended")}
              {restingStatus === "error" && t("agentStudio.builder.testAgent.voiceError", "Something went wrong")}
            </p>
            {restingStatus === "idle" && (
              <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-[#4a5d7a]">
                {t(
                  "agentStudio.builder.testAgent.voiceHint",
                  "No phone number is called — this runs the real voice pipeline (speech, thinking, voice) right here in your browser."
                )}
              </p>
            )}
            {error && <p className="mt-2 text-xs text-status-danger-text">{error}</p>}
          </div>
        </div>
      </div>

      {/* During a call: a short status line and the timer, arriving once the headline has gone. */}
      <div
        aria-live="polite"
        aria-hidden={!inCall}
        className={cn(
          "relative z-10 grid w-full transition-[grid-template-rows,opacity,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          inCall ? "grid-rows-[1fr] opacity-100 delay-200" : "grid-rows-[0fr] translate-y-3 opacity-0"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pt-3 text-center">
            <p className="font-display text-xl font-bold leading-tight text-[#0f2a5c]">
              {callStatus === "connecting" && t("agentStudio.builder.testAgent.voiceConnecting", "Connecting…")}
              {callStatus === "waiting" && t("agentStudio.builder.testAgent.voiceWaiting", "Waiting for agent…")}
              {callStatus === "live" && t("agentStudio.builder.testAgent.voiceLive", "In conversation")}
            </p>
            <p className={cn("mt-1 h-5 font-mono text-sm text-[#4a5d7a] transition-opacity duration-300", status === "live" ? "opacity-100" : "opacity-0")}>
              {mm}:{ss}
            </p>
          </div>
        </div>
      </div>

      {/* The call buttons, built like the landing page hero: the Start Call pill lifts a little, then a drop of liquid stretches out of it and
          pinches off as the Mute button while the pill narrows into End Call. The liquid layer (goo filter) draws the moving shapes, and the
          real buttons fade in on top once the shapes have settled. Run backwards when the call ends. */}
      <svg aria-hidden="true" width="0" height="0" className="pointer-events-none absolute">
        <defs>
          <filter id="voice-goo" x="-20%" y="-80%" width="140%" height="260%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
            <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>
      <div className="relative z-10 -mb-2 origin-top scale-[0.85] pt-3">
        <div
          className={cn(
            "relative h-14 w-[280px] max-w-full transition-transform duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
            lifted ? "-translate-y-3.5" : "translate-y-0"
          )}
        >
          {/* 1. At rest: the Start Call pill. */}
          <button
            onClick={startCall}
            disabled={inCall}
            tabIndex={startOn ? 0 : -1}
            aria-hidden={!startOn}
            className={cn(
              "absolute left-1/2 top-0 flex h-14 w-52 -translate-x-1/2 items-center justify-center gap-2.5 rounded-full text-base font-semibold text-white shadow-[0_12px_26px_rgba(30,111,240,0.35)] transition-[opacity,transform] duration-150 active:scale-95 motion-reduce:transition-none",
              startOn ? "opacity-100" : "pointer-events-none opacity-0"
            )}
            style={{ background: "linear-gradient(90deg,#1e6ff0 0%,#19b5e8 50%,#5fd96a 100%)" }}
          >
            <Phone size={18} />
            {t("agentStudio.builder.testAgent.voiceStart", "Start Call")}
          </button>

          {/* 2. While it moves: two blobs of liquid. The goo filter fuses them, so the drop leaves the pill as a stretching bridge that snaps. */}
          <div
            aria-hidden="true"
            className={cn("pointer-events-none absolute inset-0 transition-opacity motion-reduce:transition-none", liquidOn ? "opacity-100 duration-150" : "opacity-0 duration-300")}
            style={{ filter: "url(#voice-goo)" }}
          >
            <span
              className="absolute left-0 top-0 h-14 w-14 rounded-full transition-[transform,background-color] duration-[700ms] ease-[cubic-bezier(0.3,1.3,0.45,1)] motion-reduce:transition-none"
              style={{
                left: "50%",
                transform: `translateX(calc(-50% + ${splitPose ? -80 : 0}px)) scale(${splitPose ? 1 : 0.55})`,
                backgroundColor: splitPose ? "#f4faff" : "#19b5e8",
              }}
            />
            <span
              className="absolute top-0 h-14 overflow-hidden rounded-full transition-[width,transform] duration-[700ms] ease-[cubic-bezier(0.3,1.15,0.45,1)] motion-reduce:transition-none"
              style={{
                left: "50%",
                width: splitPose ? 148 : 208,
                transform: `translateX(calc(-50% + ${splitPose ? 34 : 0}px))`,
                background: "linear-gradient(90deg,#1e6ff0 0%,#19b5e8 50%,#5fd96a 100%)",
              }}
            >
              <span
                className={cn("absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none", splitPose ? "opacity-100" : "opacity-0")}
                style={{ background: "linear-gradient(90deg,#e5383b 0%,#f0554a 55%,#ff7a59 100%)" }}
              />
            </span>
          </div>

          {/* 3. Once split: the real buttons, exactly over the settled shapes. Mute on the left, a slightly narrower End Call on the right. */}
          <button
            onClick={toggleMic}
            disabled={!callOn || (status !== "live" && status !== "waiting")}
            tabIndex={callOn ? 0 : -1}
            aria-hidden={!callOn}
            aria-label={micMuted ? "Unmute" : "Mute"}
            className={cn(
              "absolute top-0 flex h-14 w-14 items-center justify-center rounded-full border border-white/80 bg-[#f4faff] text-[#0f2a5c] shadow-[0_9px_22px_rgba(77,134,206,0.22)] transition-[opacity,background-color] duration-300 hover:bg-white motion-reduce:transition-none",
              // The dimmed "disabled" look only applies while the button is on show; hidden, it must stay fully transparent.
              callOn ? "opacity-100 disabled:opacity-60" : "pointer-events-none opacity-0"
            )}
            style={{ left: "50%", transform: "translateX(calc(-50% - 80px))" }}
          >
            {micMuted ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
          <button
            onClick={endCall}
            tabIndex={callOn ? 0 : -1}
            aria-hidden={!callOn}
            className={cn(
              "absolute top-0 flex h-14 w-[148px] items-center justify-center gap-2 rounded-full text-base font-semibold text-white shadow-[0_12px_26px_rgba(229,57,59,0.35)] transition-opacity duration-300 active:brightness-95 motion-reduce:transition-none",
              callOn ? "opacity-100" : "pointer-events-none opacity-0"
            )}
            style={{ left: "50%", transform: "translateX(calc(-50% + 34px))", background: "linear-gradient(90deg,#e5383b 0%,#f0554a 55%,#ff7a59 100%)" }}
          >
            <Phone size={18} className="rotate-[135deg]" />
            {t("agentStudio.builder.testAgent.voiceEnd", "End Call")}
          </button>
        </div>
      </div>
    </div>
  );
}
