"""Real acoustic echo cancellation (AEC) for the live call audio pipeline.

Thin wrapper around the `speexdsp` SWIG bindings (github.com/xiongyihui/speexdsp-python) — same
pattern as vad.py: keep the library's actual API out of the callers, so the rest of the codebase
only ever deals with raw PCM bytes.

Switched to this binding (2026-08-25) after `pyspeexaec` (the originally-planned package) failed
to build in CI: it bundles its own vendored, incompletely-packaged copy of the Speex source rather
than linking the system library, and has had a single unmaintained release since 2022 with no
Linux wheel ever published. This binding instead links against the system `libspeexdsp` we already
install via apt (see backend/Dockerfile) and operates on plain `bytes` directly (via SWIG's
std::string<->bytes mapping) — no numpy dependency needed either.

This augments, not replaces, the ECHO_SUPPRESSION_MS heuristic in vad.py — real AEC reduces echo
but doesn't guarantee zero residual, so the timing guard stays in place as a second layer.

Speex's canceller requires a FIXED frame_size for its whole lifetime. Vobiz's actual per-frame
byte count isn't documented, so callers should size the canceller lazily off the first real
inbound frame of each call (see telephony.py's audio_stream) rather than guessing a constant.
"""

from speexdsp import EchoCanceller

BYTES_PER_SAMPLE = 2  # 16-bit PCM
DEFAULT_FILTER_LENGTH_MS = 250  # max echo-tail (delay) the canceller can model


def create_canceller(sample_rate: int, frame_size: int, filter_length_ms: int = DEFAULT_FILTER_LENGTH_MS):
    filter_length = max(frame_size, int(sample_rate * filter_length_ms / 1000))
    return EchoCanceller.create(frame_size, filter_length, sample_rate, 1, 1)


def cancel(canceller, mic_frame: bytes, reference_frame: bytes) -> bytes:
    return canceller.process(mic_frame, reference_frame)


def pop_reference_frame(reference_buffer: bytearray, num_bytes: int) -> bytes | None:
    """Pulls exactly num_bytes off the front of the rolling reference buffer, or None if not
    enough has been buffered yet (e.g. the agent hasn't spoken recently) — callers should treat
    None as "skip AEC for this frame, pass it through unchanged"."""
    if len(reference_buffer) < num_bytes:
        return None
    chunk = bytes(reference_buffer[:num_bytes])
    del reference_buffer[:num_bytes]
    return chunk
