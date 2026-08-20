"""Minimal energy-based voice-activity detection for inbound call audio.

Not a real VAD model (webrtcvad/silero) — a deliberate v1 simplification, flagged as such.
Vobiz's inbound "media" frames arrive continuously (~50/sec) regardless of whether the caller
is actually speaking, so silence has to be detected from the audio itself, not from the
absence of frames. Swappable behind these functions if a real model is needed later.
"""

import audioop

SPEECH_ENERGY_THRESHOLD = 300  # RMS on 16-bit PCM — needs tuning against real call audio
MIN_SPEECH_SECONDS = 0.3  # guards against a stray cough finalizing an empty/near-empty turn

# Ignore inbound "speech" for this long right after we send a playAudio frame out, as a guard
# against the agent's own voice bleeding back up the line and false-triggering barge-in. Not
# real acoustic echo cancellation (AEC) — this is a pragmatic time-window heuristic, and it
# only covers the moment right after a frame is *sent*, not the full duration Vobiz spends
# actually playing a longer chunk — a real gap versus true AEC, not a full substitute for it.
ECHO_SUPPRESSION_MS = 250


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


def dynamic_endpointing_ms(min_ms: int, max_ms: int, speech_duration_s: float, reference_s: float = 4.0) -> float:
    """Scales the required silence-before-finalizing between min_ms and max_ms based on how
    long the caller has already been talking (first-speech to last-speech in the current
    utterance). A quick "yes"/"no" gets a short, snappy endpointing delay; a longer utterance
    gets more patience before being cut off mid-thought, capped at max_ms once speech_duration_s
    reaches reference_s."""
    if max_ms <= min_ms:
        return min_ms
    fraction = max(0.0, min(1.0, speech_duration_s / reference_s)) if reference_s > 0 else 1.0
    return min_ms + (max_ms - min_ms) * fraction
