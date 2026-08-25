"""Real acoustic echo cancellation (AEC) for the live call audio pipeline.

Thin wrapper around pyspeexaec (Speex DSP's echo canceller) — same pattern as vad.py: keep the
library's actual API (numpy int16 arrays, frame-based state machine) out of the callers, so the
rest of the codebase only ever deals with raw PCM bytes.

This augments, not replaces, the ECHO_SUPPRESSION_MS heuristic in vad.py — real AEC reduces echo
but doesn't guarantee zero residual, so the timing guard stays in place as a second layer.

Speex's canceller requires a FIXED frame_size for its whole lifetime. Vobiz's actual per-frame
byte count isn't documented, so callers should size the canceller lazily off the first real
inbound frame of each call (see telephony.py's audio_stream) rather than guessing a constant.
"""

import numpy as np
import pyspeexaec

BYTES_PER_SAMPLE = 2  # 16-bit PCM
DEFAULT_FILTER_LENGTH_MS = 250  # max echo-tail (delay) the canceller can model


def create_canceller(sample_rate: int, frame_size: int, filter_length_ms: int = DEFAULT_FILTER_LENGTH_MS):
    filter_length = max(frame_size, int(sample_rate * filter_length_ms / 1000))
    return pyspeexaec.EchoCanceller(
        frame_size=frame_size,
        filter_length=filter_length,
        sample_rate=sample_rate,
        mics=1,
        speakers=1,
        use_preprocess=False,
    )


def cancel(canceller, mic_frame: bytes, reference_frame: bytes) -> bytes:
    mic_arr = np.frombuffer(mic_frame, dtype=np.int16).reshape(-1, 1)
    ref_arr = np.frombuffer(reference_frame, dtype=np.int16).reshape(-1, 1)
    out_arr = canceller.process(mic_arr, ref_arr)
    return np.asarray(out_arr, dtype=np.int16).tobytes()


def pop_reference_frame(reference_buffer: bytearray, num_bytes: int) -> bytes | None:
    """Pulls exactly num_bytes off the front of the rolling reference buffer, or None if not
    enough has been buffered yet (e.g. the agent hasn't spoken recently) — callers should treat
    None as "skip AEC for this frame, pass it through unchanged"."""
    if len(reference_buffer) < num_bytes:
        return None
    chunk = bytes(reference_buffer[:num_bytes])
    del reference_buffer[:num_bytes]
    return chunk
