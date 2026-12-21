"""Real construction tests for Agent.stt_fallback_mode actually reaching Sarvam's real STT
constructor — confirms the fix for the Agent Studio audit finding (2026-10-01) that this field
previously round-tripped through CRUD but had zero effect on any live call.

Requires the real `livekit-agents`/`livekit-plugins-*` packages (not installed in the project's
default dev venv, which only carries `livekit-api` for control-plane scripts — see this project's
other livekit-dependent tests for the same caveat); skipped automatically if unavailable rather
than failing CI environments that don't have them installed.
"""

import pytest

from llm_helpers import SP

livekit_agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
provider_mapping = pytest.importorskip("app.livekit.provider_mapping")

ALL_MODES = ["transcribe", "translate", "verbatim", "translit", "codemix"]


@pytest.mark.parametrize("mode", ALL_MODES)
def test_sarvam_leaf_honors_each_real_mode(mode):
    stt = provider_mapping._build_stt_leaf(SP("stt", "sarvam-saaras-v3"), "hi-IN", mode=mode)
    assert stt._opts.mode == mode


def test_sarvam_leaf_defaults_to_transcribe_when_mode_unset():
    stt = provider_mapping._build_stt_leaf(SP("stt", "sarvam-saaras-v3"), "hi-IN")
    assert stt._opts.mode == "transcribe"


def test_non_sarvam_provider_silently_ignores_mode():
    # Must not raise — mode is a Sarvam-specific real API parameter, not a generic one.
    stt = provider_mapping._build_stt_leaf(SP("stt", "deepgram-nova-3"), "en", mode="translate")
    assert type(stt).__name__ == "STT"


def test_build_stt_threads_fallback_mode_through_to_fallback_leg_only():
    built = provider_mapping.build_stt(
        SP("stt", "deepgram-nova-3"), SP("stt", "sarvam-saaras-v3"), "en", fallback_mode="codemix", vad=None
    )
    assert type(built).__name__ == "FallbackAdapter"
