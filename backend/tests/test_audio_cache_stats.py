"""H12: per-tenant and per-call counters, and the log line (written before the code). Counters only, never line text."""

from __future__ import annotations

import logging

import pytest

from app.tts.audio_cache import AudioCache
from app.tts.clip_crypto import ClipCrypto
from tests.audio_cache_fakes import FakeKeyMap, FakeStorage, fake_wav

A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
ARGS = dict(script_version="v1", voice="vf1:x", language="hindi", sample_rate=16000)


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "pii_encryption_master_key", "unit-test-master-key-not-a-secret")


async def _synth(text, *, language, voice, sample_rate):
    return fake_wav(text[:6])


def make(**kw):
    return AudioCache(
        storage=FakeStorage(), fixed_storage=FakeStorage(), keymap=FakeKeyMap(), crypto=ClipCrypto(), synth=_synth,
        render_on_miss=False, **kw,
    )


async def test_counters_are_kept_per_tenant():
    cache = make()
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)  # live
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)  # cached
    await cache.speak(B, text="theek hai", fixed=True, **ARGS)  # live
    a, b = cache.snapshot(tenant_id=A), cache.snapshot(tenant_id=B)
    assert a["live_chars"] == len("haan ji") and a["cached_chars"] == len("haan ji") and a["hit"] == 1 and a["miss"] == 1
    assert b["live_chars"] == len("theek hai") and b["cached_chars"] == 0 and b["hit"] == 0 and b["miss"] == 1
    total = cache.snapshot()
    assert total["live_chars"] == a["live_chars"] + b["live_chars"]


async def test_counters_are_kept_per_call():
    cache = make()
    await cache.speak(A, text="haan ji", fixed=True, call_id="c1", **ARGS)
    await cache.speak(A, text="haan ji", fixed=True, call_id="c1", **ARGS)
    await cache.speak(A, text="haan ji", fixed=True, call_id="c2", **ARGS)
    c1, c2 = cache.snapshot(call_id="c1"), cache.snapshot(call_id="c2")
    assert c1["live_chars"] == 7 and c1["cached_chars"] == 7
    assert c2["live_chars"] == 0 and c2["cached_chars"] == 7


async def test_get_clip_hit_counts_cached_chars_for_the_call():
    cache = make()
    await cache.store_clip(A, text="haan ji", audio=fake_wav(), fixed=True, **ARGS)
    assert await cache.get_clip(A, text="haan ji", call_id="c1", **ARGS) is not None
    assert cache.snapshot(call_id="c1")["cached_chars"] == 7
    assert cache.snapshot(call_id="c1")["hot_hit"] == 1


def test_snapshot_of_unknown_tenant_or_call_is_zeroes():
    cache = make()
    snap = cache.snapshot(tenant_id=A)
    assert snap["hit"] == 0 and snap["live_chars"] == 0 and snap["cached_share_pct"] == 0.0


async def test_cached_share_is_cached_over_total_chars():
    cache = make()
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)
    snap = cache.snapshot(tenant_id=A)
    assert snap["cached_share_pct"] == pytest.approx(100 * 14 / 21, abs=0.01)


async def test_saved_inr_is_absent_without_a_cost_rate():
    cache = make()
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)
    assert cache.snapshot(tenant_id=A)["saved_inr"] is None


async def test_saved_inr_uses_the_configured_rate():
    cache = make(cost_per_1k_chars_inr=10.0)
    await cache.store_clip(A, text="haan ji", audio=fake_wav(), fixed=True, **ARGS)
    for _ in range(3):
        await cache.get_clip(A, text="haan ji", **ARGS)
    assert cache.snapshot(tenant_id=A)["saved_inr"] == pytest.approx(3 * 7 / 1000 * 10.0)


async def test_finish_call_logs_one_line_with_counters_and_clears_the_call(caplog):
    caplog.set_level(logging.INFO, logger="audio_cache")
    cache = make()
    await cache.speak(A, text="haan ji", fixed=True, call_id="c1", **ARGS)
    await cache.speak(A, text="haan ji", fixed=True, call_id="c1", **ARGS)
    summary = cache.finish_call("c1", A)
    assert summary["live_chars"] == 7 and summary["cached_chars"] == 7
    lines = [r.getMessage() for r in caplog.records if "AUDIO_CACHE_CALL_SUMMARY" in r.getMessage()]
    assert len(lines) == 1
    for token in ("call=c1", f"tenant={A}", "live_chars=7", "cached_chars=7", "hit=1", "miss=1"):
        assert token in lines[0]
    assert cache.snapshot(call_id="c1")["live_chars"] == 0  # cleared
    assert cache.finish_call("c1", A)["live_chars"] == 0  # second call is a no-op summary


async def test_finish_call_logs_nothing_when_the_call_never_used_the_cache(caplog):
    caplog.set_level(logging.INFO, logger="audio_cache")
    cache = make()
    cache.finish_call("never-used", A)
    assert not [r for r in caplog.records if "AUDIO_CACHE_CALL_SUMMARY" in r.getMessage()]


async def test_no_stats_log_line_contains_line_text(caplog):
    caplog.set_level(logging.DEBUG)
    secret = "SENTINEL-PHRASE-do-not-log"
    cache = make(cost_per_1k_chars_inr=1.0)
    await cache.speak(A, text=secret, fixed=True, call_id="c9", **ARGS)
    await cache.speak(A, text=secret, fixed=True, call_id="c9", **ARGS)
    cache.finish_call("c9", A)
    cache.log_tenant_stats(A)
    joined = " ".join(r.getMessage() for r in caplog.records)
    assert "SENTINEL" not in joined and "sentinel" not in joined
    assert "AUDIO_CACHE_TENANT_STATS" in joined
