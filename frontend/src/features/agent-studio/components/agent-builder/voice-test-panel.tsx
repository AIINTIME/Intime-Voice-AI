"use client";

import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { createTestCallToken } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

type CallStatus = "idle" | "connecting" | "waiting" | "live" | "ended" | "error";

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
    setStatus("connecting");
    try {
      const { url, token } = await createTestCallToken(agentId);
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
      await room.localParticipant.setMicrophoneEnabled(true);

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

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <div
        className={cn(
          "flex h-24 w-24 items-center justify-center rounded-full bg-gradient-accent text-white shadow-neu-raised-sm transition-transform dark:shadow-none",
          agentSpeaking && status === "live" && "scale-110"
        )}
      >
        <Phone size={32} />
      </div>

      <div className="text-center">
        <p className="font-display text-base font-semibold text-ink dark:text-ink-dark">
          {status === "idle" && t("agentStudio.builder.testAgent.voiceIdle", "Start a voice conversation with this agent")}
          {status === "connecting" && t("agentStudio.builder.testAgent.voiceConnecting", "Connecting…")}
          {status === "waiting" && t("agentStudio.builder.testAgent.voiceWaiting", "Waiting for agent…")}
          {status === "live" && t("agentStudio.builder.testAgent.voiceLive", "In conversation")}
          {status === "ended" && t("agentStudio.builder.testAgent.voiceEnded", "Call ended")}
          {status === "error" && t("agentStudio.builder.testAgent.voiceError", "Something went wrong")}
        </p>
        {status === "live" && (
          <p className="mt-1 font-mono text-xs text-ink-muted dark:text-ink-dark-muted">
            {mm}:{ss}
          </p>
        )}
        {status === "idle" && (
          <p className="mt-1 max-w-xs text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.builder.testAgent.voiceHint",
              "No phone number is called — this runs the real voice pipeline (speech, thinking, voice) right here in your browser."
            )}
          </p>
        )}
        {error && <p className="mt-2 text-xs text-status-danger-text dark:text-status-danger">{error}</p>}
      </div>

      <div className="flex items-center gap-3">
        {status === "idle" || status === "ended" || status === "error" ? (
          <button
            onClick={startCall}
            className="flex items-center gap-2 rounded-full bg-gradient-accent px-6 py-3 text-sm font-semibold text-white shadow-neu-raised-sm hover:brightness-95 dark:shadow-none"
          >
            <Phone size={16} />
            {t("agentStudio.builder.testAgent.voiceStart", "Start Call")}
          </button>
        ) : (
          <>
            <button
              onClick={toggleMic}
              disabled={status !== "live" && status !== "waiting"}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-ink/5 text-ink hover:bg-ink/10 disabled:opacity-40 dark:bg-white/10 dark:text-ink-dark dark:hover:bg-white/20"
              aria-label={micMuted ? "Unmute" : "Mute"}
            >
              {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
            <button
              onClick={endCall}
              className="flex items-center gap-2 rounded-full bg-status-danger px-6 py-3 text-sm font-semibold text-white hover:brightness-95"
            >
              <PhoneOff size={16} />
              {t("agentStudio.builder.testAgent.voiceEnd", "End Call")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
