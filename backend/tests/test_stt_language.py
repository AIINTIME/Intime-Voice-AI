"""The saved STT language (a label like "English (India)", a short code, "unknown" or nothing) must be turned into a
value the vendor accepts, and must never stop a call from starting. Regression: Sarvam raised
"language english (india) is not supported for model saaras:v3" and the call died at build time (2026-12-21)."""

import pytest

from llm_helpers import SP

livekit_agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
provider_mapping = pytest.importorskip("app.livekit.provider_mapping")
from app.livekit import stt_language as sl  # noqa: E402

SARVAM = "sarvam-saaras-v3"
UI_LABELS = ["English (India)", "Hindi", "English (US)", "Hinglish (code-switched)"]


def r(provider, raw, model=None):
    return sl.resolve(provider, model, raw)


def test_the_failing_label_now_maps_to_a_sarvam_code():
    assert r(SARVAM, "English (India)") == "en-IN"


@pytest.mark.parametrize("label,expected", [
    ("English (India)", "en-IN"), ("Hindi", "hi-IN"), ("English (US)", "en-IN"), ("Hinglish (code-switched)", "hi-IN"),
    ("hi", "hi-IN"), ("hin", "hi-IN"), ("hi_IN", "hi-IN"), ("en", "en-IN"), ("bn", "bn-IN"), ("or", "od-IN"),
    ("od-IN", "od-IN"), ("unknown", "unknown"), ("auto", "unknown"),
])
def test_sarvam_table(label, expected):
    assert r(SARVAM, label) == expected


def test_sarvam_unset_keeps_the_old_default_and_unsupported_goes_to_auto_detect():
    assert r(SARVAM, None) == "en-IN" and r(SARVAM, "") == "en-IN"
    for unsupported in ("Arabic", "es", "fr", "de", "Klingon"):
        assert r(SARVAM, unsupported) == "unknown"


@pytest.mark.parametrize("label,expected", [
    ("English (India)", "en-IN"), ("English (US)", "en-US"), ("en", "en"), ("Hindi", "hi"),
    ("Hinglish (code-switched)", "multi"), ("bn", "bn"), ("or", "or"), ("unknown", "multi"),
])
def test_deepgram_table(label, expected):
    assert r("deepgram-nova-3", label) == expected


def test_deepgram_unset_sends_nothing():
    assert r("deepgram-nova-3", None) is None


@pytest.mark.parametrize("provider", ["cartesia-ink-whisper", "elevenlabs-scribe", "openai-gpt-4o-transcribe",
                                      "openai-mini-transcribe", "openai-gpt-transcribe", "openai-whisper-1"])
def test_base_code_vendors_never_get_a_regional_code_or_label(provider):
    assert r(provider, "English (India)") == "en"
    assert r(provider, "English (US)") == "en"
    assert r(provider, "Hindi") == "hi"
    assert r(provider, "Hinglish (code-switched)") == "hi"
    assert r(provider, "hi-IN") == "hi"
    assert r(provider, "unknown") is None
    assert r(provider, None) is None


def test_cartesia_ink_2_never_sends_a_language_and_odia_is_not_sent_to_whisper_vendors():
    for raw in UI_LABELS + ["hi", "bn", "unknown"]:
        assert r("cartesia-ink-2", raw) is None
    assert r("cartesia-ink-whisper", "or") is None
    assert r("openai-whisper-1", "or") is None
    assert r("elevenlabs-scribe", "or") == "or"


def test_inworld_only_gets_languages_it_lists():
    assert r("inworld-stt-1", "English (India)") == "en"
    assert r("inworld-stt-1", "Hindi") == "hi"
    for unsupported in ("bn", "ta", "te", "ur", "or"):
        assert r("inworld-stt-1", unsupported) is None


def test_smallest_pulse_and_pulse_2():
    assert r("smallest-pulse", "Hindi", "pulse") == "hi"
    assert r("smallest-pulse", "ta", "pulse") == "ta"
    assert r("smallest-pulse", "pa", "pulse") is None
    assert r("smallest-pulse", "English (India)", "pulse-2") == "en"
    assert r("smallest-pulse", "Hindi", "pulse-2") is None  # pulse-2 closes the socket on anything but English


def test_a_vendor_this_module_does_not_cover_is_left_alone():
    assert r("soniox-realtime", "English (India)") is None


@pytest.mark.parametrize("junk", ["Klingon", "x" * 200, "  ", "12345", "English (Mars)", "💥", None, ""])
def test_junk_never_raises_for_any_vendor(junk):
    for provider in [SARVAM, "deepgram-nova-3", "cartesia-ink-whisper", "cartesia-ink-2", "elevenlabs-scribe",
                     "openai-whisper-1", "inworld-stt-1", "smallest-pulse", "soniox-realtime", "no-such-vendor"]:
        sl.resolve(provider, None, junk)


# Real plugin construction (no network): every UI label and every fallback code builds on every vendor.
LEGS = [
    ("sarvam-saaras-v3", None), ("deepgram-nova-3", None), ("cartesia-ink-whisper", None), ("cartesia-ink-2", None),
    ("elevenlabs-scribe", None), ("openai-gpt-4o-transcribe", None), ("openai-whisper-1", None),
    ("inworld-stt-1", None), ("smallest-pulse", None),
]
SAVED = UI_LABELS + ["en", "en-IN", "hi", "bn", "mr", "ta", "te", "kn", "ml", "gu", "pa", "or", "as", "ur", "ar", "es",
                     "fr", "de", "unknown", "Klingon", None]


@pytest.mark.parametrize("provider,_", LEGS)
@pytest.mark.parametrize("saved", SAVED)
def test_every_saved_language_builds_every_vendor(provider, _, saved):
    stt = provider_mapping._build_stt_leaf(SP("stt", provider), saved)
    assert stt is not None


def test_the_exact_failing_case_builds_and_carries_the_right_code():
    stt = provider_mapping._build_stt_leaf(SP("stt", SARVAM), "English (India)")
    assert stt._opts.language == "en-IN"


def test_sarvam_fallback_code_hi_now_builds():
    built = provider_mapping.build_stt(SP("stt", "deepgram-nova-3"), SP("stt", SARVAM), "English (India)",
                                       fallback_language="hi", vad=None)
    assert type(built).__name__ == "FallbackAdapter"


def test_sarvam_fallback_unknown_means_auto_detect():
    built = provider_mapping.build_stt(SP("stt", "deepgram-nova-3"), SP("stt", SARVAM), "en",
                                       fallback_language="unknown", vad=None)
    assert built._stt_instances[1]._opts.language == "unknown"


def test_a_vendor_that_still_rejects_the_language_is_rebuilt_without_it(monkeypatch):
    calls = []
    real = provider_mapping._build_stt_leaf_raw

    def flaky(speech, language, **kw):
        calls.append(language)
        if len(calls) == 1:
            raise ValueError("language xx is not supported for model saaras:v3")
        return real(speech, language, **kw)

    monkeypatch.setattr(provider_mapping, "_build_stt_leaf_raw", flaky)
    stt = provider_mapping._build_stt_leaf(SP("stt", SARVAM), "Hindi")
    assert calls == ["hi-IN", "unknown"] and stt._opts.language == "unknown"
