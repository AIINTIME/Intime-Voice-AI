"""Voice-activity detection for inbound call audio: an energy check backed by a real speech
classifier (webrtcvad — Google's WebRTC voice activity detector).

Vobiz's inbound "media" frames arrive continuously (~50/sec) regardless of whether the caller is
actually speaking, so silence has to be detected from the audio itself, not from the absence of
frames. Energy (RMS) alone can't tell loud background noise (a TV, a barking dog, another person
nearby) apart from the caller actually talking — both just look "loud" — which could cause a
false barge-in on noise that was never directed at the agent. webrtcvad fixes that: it's a real
speech/non-speech classifier (the same one WebRTC uses for video calls, which are full of
background noise), not a loudness meter.

Kept as two stages rather than replacing RMS outright: energy is checked first as a cheap,
near-zero-cost filter (skip the classifier entirely on frames that are obviously silence), then
webrtcvad confirms whether what's left is actually speech. If webrtcvad can't process a given
frame (Vobiz's real per-frame chunk length isn't documented, and webrtcvad requires an exact
10/20/30ms frame at 8000/16000/32000Hz), this fails open to the energy-only result rather than
ever silently stopping speech detection.
"""

import audioop
import logging

import webrtcvad

logger = logging.getLogger("vad")

SPEECH_ENERGY_THRESHOLD = 300  # RMS on 16-bit PCM — needs tuning against real call audio
MIN_SPEECH_SECONDS = 0.3  # guards against a stray cough finalizing an empty/near-empty turn

# 0 (least aggressive about filtering out non-speech) to 3 (most aggressive) — 2 is a moderate
# middle ground, erring toward not missing genuine speech over aggressively rejecting noise.
VAD_AGGRESSIVENESS = 2
_webrtc_vad = webrtcvad.Vad(VAD_AGGRESSIVENESS)
_VALID_FRAME_DURATIONS_MS = (10, 20, 30)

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


def _frame_duration_ms(pcm16_bytes: bytes, sample_rate: int) -> float:
    num_samples = len(pcm16_bytes) / 2  # 16-bit PCM = 2 bytes/sample
    return (num_samples / sample_rate) * 1000 if sample_rate else 0


def is_speech(pcm16_bytes: bytes, sample_rate: int, threshold: int = SPEECH_ENERGY_THRESHOLD) -> bool:
    if frame_rms(pcm16_bytes) <= threshold:
        return False  # too quiet regardless — cheap early exit, never worth classifying

    # Loud enough by energy alone — confirm it's actually speech, not just loud noise, before
    # letting it count. webrtcvad requires an exact 10/20/30ms frame at a rate it supports; if
    # Vobiz's real chunk size or rate doesn't line up, fall back to the energy-only verdict
    # (True, since we already passed the threshold above) rather than rejecting a real frame the
    # classifier simply couldn't accept.
    if sample_rate not in (8000, 16000, 32000):
        return True
    duration_ms = round(_frame_duration_ms(pcm16_bytes, sample_rate))
    if duration_ms not in _VALID_FRAME_DURATIONS_MS:
        return True
    try:
        return _webrtc_vad.is_speech(pcm16_bytes, sample_rate)
    except Exception:
        logger.exception("webrtcvad classification failed — falling back to energy-only result")
        return True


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
