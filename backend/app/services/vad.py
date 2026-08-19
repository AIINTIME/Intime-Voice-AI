"""Minimal energy-based voice-activity detection for inbound call audio.

Not a real VAD model (webrtcvad/silero) — a deliberate v1 simplification, flagged as such.
Vobiz's inbound "media" frames arrive continuously (~50/sec) regardless of whether the caller
is actually speaking, so silence has to be detected from the audio itself, not from the
absence of frames. Swappable behind these functions if a real model is needed later.
"""

import audioop

SPEECH_ENERGY_THRESHOLD = 300  # RMS on 16-bit PCM — needs tuning against real call audio
MIN_SPEECH_SECONDS = 0.3  # guards against a stray cough finalizing an empty/near-empty turn


def frame_rms(pcm16_bytes: bytes) -> int:
    if not pcm16_bytes:
        return 0
    return audioop.rms(pcm16_bytes, 2)


def is_speech(pcm16_bytes: bytes, threshold: int = SPEECH_ENERGY_THRESHOLD) -> bool:
    return frame_rms(pcm16_bytes) > threshold


def barge_in_sustain_ms(barge_in_sensitivity: int) -> int:
    """Higher sensitivity -> less sustained speech required before interrupting the agent."""
    sensitivity = max(0, min(100, barge_in_sensitivity))
    return max(80, 400 - 3 * sensitivity)
