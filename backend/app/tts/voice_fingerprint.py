"""voice_fingerprint: the `voice` part of an audio cache key (H12).

One short string that changes whenever anything that alters how a cached line SOUNDS changes:
  * the TTS provider and voice id,
  * the pinned TTS model set (app/providers/tts/models.py),
  * tuning: speaking rate, temperature, emotions, fallback language, and the steering note when expressive mode is on,
  * the pronunciation normaliser and its dictionary (or "raw" when normalising is off),
  * the tenant pronunciation lexicon version (H17), passed in by the caller, "" when there is none.

A change in any of them gives a new key, so the old clip is unreachable and never replayed. The parts are hashed. Raw voice ids
and provider names do not appear in the result, so it is safe to log.

Speaking rate here is the agent's setting. H17's per-call pacing (0.9 to 1.1) is not in the key: a short clip may play at
normal speed while a caller is slowed. [TO CONFIRM with the H12 owner]
"""

from __future__ import annotations

import hashlib

_VERSION = "vf1"  # bump when the recipe below changes, so old keys are abandoned on purpose


def voice_fingerprint(agent_row, *, lexicon_version: str = "") -> str:
    from app.config import settings
    from app.livekit import greeting_audio, tts_normalizer

    parts = [
        str(getattr(agent_row, "tts_primary_voice", "") or ""),
        str(getattr(agent_row, "tts_primary_voice_id", "") or ""),
        greeting_audio.pinned_models_fingerprint(),
        greeting_audio.tuning_for_agent(agent_row),
        tts_normalizer.dictionary_fingerprint() if settings.tts_normalize_enabled else "raw",
        str(lexicon_version or ""),
    ]
    digest = hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:32]
    return f"{_VERSION}:{digest}"
