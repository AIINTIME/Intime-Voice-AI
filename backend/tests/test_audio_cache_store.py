"""H12 audio cache: clip store, get_clip, prerender, speak, purge, S1 to S6 (Task 0, written before the implementation)."""

from __future__ import annotations

import asyncio
import logging
import time

import pytest

from app.tts.audio_cache import AudioCache, RenderTarget, ScriptSpec, cache_key
from app.tts.clip_crypto import ClipCrypto, ClipCryptoError
from tests.audio_cache_fakes import FakeKeyMap, FakeRedisClient, FakeStorage, fake_wav

A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
ARGS = dict(script_version="v1", voice="voice-a", language="hi", sample_rate=16000)
LINE = "Ek minute, main check karti hoon"


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "pii_encryption_master_key", "unit-test-master-key-not-a-secret")


class Synth:
    """Counts live TTS calls. Fails the test when called if forbid=True."""

    def __init__(self, forbid: bool = False):
        self.calls: list[str] = []
        self.forbid = forbid

    async def __call__(self, text: str, *, language: str, voice: str, sample_rate: int):
        assert not self.forbid, "live TTS was called on a lookup path"
        self.calls.append(text)
        return fake_wav(text[:6])


def make(synth=None, *, zero_retention=lambda t: False, storage=None, fixed_storage=None, keymap=None, **kw):
    storage = storage or FakeStorage()
    fixed_storage = fixed_storage or FakeStorage()
    keymap = keymap or FakeKeyMap()
    cache = AudioCache(
        storage=storage,
        fixed_storage=fixed_storage,
        keymap=keymap,
        crypto=ClipCrypto(),
        synth=synth,
        is_zero_retention=zero_retention,
        **kw,
    )
    return cache, storage, fixed_storage, keymap


def rebuild(storage, fixed_storage, keymap, synth=None, **kw):
    """A fresh worker: same stores, empty hot memory, pure lookup (no render on miss)."""
    kw.setdefault("render_on_miss", False)
    return make(synth, storage=storage, fixed_storage=fixed_storage, keymap=keymap, **kw)[0]


# ---- S1: instant clip, miss returns None, background render ---------------------------------------------------
async def test_s1_prerendered_clip_is_returned_from_storage_then_memory():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth)
    spec = ScriptSpec(A, "v1", {"hi": [LINE]}, [RenderTarget("voice-a", 16000)])
    report = await cache.prerender_fixed_lines(spec)
    assert report.rendered == 1 and report.skipped == []

    worker = rebuild(storage, fixed, keymap, Synth(forbid=True))
    first = await worker.get_clip(A, text=LINE, **ARGS)
    assert first == fake_wav(LINE[:6])
    gets_after_first = fixed.gets + storage.gets
    second = await worker.get_clip(A, text=LINE, **ARGS)
    assert second == first
    assert fixed.gets + storage.gets == gets_after_first  # served from hot memory


async def test_s1_miss_returns_none_and_never_calls_live_tts():
    cache, *_ = make(Synth(forbid=True), render_on_miss=False)
    assert await cache.get_clip(A, text=LINE, **ARGS) is None


async def test_s1_get_clip_returns_before_any_synthesis_runs():
    synth = Synth()
    cache, *_ = make(synth)
    assert await cache.get_clip(A, text=LINE, **ARGS) is None
    assert synth.calls == []  # the render is scheduled, never awaited by the lookup
    await cache.drain_renders()


async def test_s1_miss_schedules_background_render_for_next_time():
    synth = Synth()
    cache, *_ = make(synth)
    assert await cache.get_clip(A, text=LINE, **ARGS) is None
    await cache.drain_renders()
    assert synth.calls == [LINE]
    assert await cache.get_clip(A, text=LINE, **ARGS) == fake_wav(LINE[:6])


async def test_s1_two_misses_render_once():
    synth = Synth()
    cache, *_ = make(synth)
    await cache.get_clip(A, text=LINE, **ARGS)
    await cache.get_clip(A, text=LINE, **ARGS)
    await cache.drain_renders()
    assert synth.calls == [LINE]


async def test_s1_uncacheable_miss_schedules_nothing():
    synth = Synth()
    cache, *_ = make(synth)
    assert await cache.get_clip(A, text="Price is 65 lakh", **ARGS) is None
    await cache.drain_renders()
    assert synth.calls == []


async def test_s1_slow_storage_hits_the_hard_timeout_and_returns_none():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth)
    await cache.prerender_fixed_lines(ScriptSpec(A, "v1", {"hi": [LINE]}, [RenderTarget("voice-a", 16000)]))
    slow = FakeStorage(delay_s=1.0)
    slow.files = dict(fixed.files)
    worker = rebuild(storage, slow, keymap, Synth(forbid=True), lookup_timeout_s=0.05)
    t0 = time.perf_counter()
    assert await worker.get_clip(A, text=LINE, **ARGS) is None
    assert time.perf_counter() - t0 < 0.5


async def test_s1_warm_hot_loads_clips_so_lookup_skips_storage():
    cache, storage, fixed, keymap = make(Synth())
    await cache.prerender_fixed_lines(ScriptSpec(A, "v1", {"hi": [LINE]}, [RenderTarget("voice-a", 16000)]))
    worker = rebuild(storage, fixed, keymap, Synth(forbid=True))
    assert await worker.warm_hot(A, lines=[LINE, "never rendered"], **ARGS) == 1
    before = fixed.gets + storage.gets
    assert await worker.get_clip(A, text=LINE, **ARGS) == fake_wav(LINE[:6])
    assert fixed.gets + storage.gets == before


async def test_hot_memory_is_capped_by_bytes():
    cache, *_ = make(Synth(), hot_max_bytes=len(fake_wav("xxxxxx")) * 2)
    for i in range(5):
        await cache.store_clip(A, text=f"line number {chr(97 + i)}", audio=fake_wav("xxxxxx"), fixed=True, **ARGS)
    assert cache.hot_bytes() <= len(fake_wav("xxxxxx")) * 2


# ---- S2: never cache a price, a digit or a name -------------------------------------------------------------------
@pytest.mark.parametrize(
    "text,kw",
    [
        ("The 3 BHK starts from sixty five lakh rupees", {}),
        ("Namaste Ravi ji", {"has_caller_name": True}),
        ("Your number is nau aath 9876", {}),
    ],
)
async def test_s2_uncacheable_lines_are_not_stored(text, kw):
    cache, storage, fixed, keymap = make(Synth())
    stored = await cache.store_clip(A, text=text, audio=fake_wav(), fixed=True, **kw, **ARGS)
    assert stored is False
    assert storage.files == {} and fixed.files == {} and keymap.map == {}


async def test_s2_speak_of_a_price_goes_live_and_stores_nothing():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth)
    result = await cache.speak(A, text="Starts from sixty five lakh rupees", **ARGS)
    assert result.audio is not None and result.cached is False and result.stored is False
    assert synth.calls == ["Starts from sixty five lakh rupees"]
    assert storage.files == {} and fixed.files == {} and keymap.map == {}


# ---- S3: new voice or script version, purge ---------------------------------------------------------------------
async def test_s3_new_voice_or_version_cannot_reach_old_clip():
    cache, *_ = make(Synth())
    await cache.store_clip(A, text=LINE, audio=fake_wav(), fixed=True, **ARGS)
    assert await cache.get_clip(A, text=LINE, **ARGS) is not None
    cache.synth = None  # lookups below must not render
    assert await cache.get_clip(A, text=LINE, **{**ARGS, "voice": "voice-b"}) is None
    assert await cache.get_clip(A, text=LINE, **{**ARGS, "script_version": "v2"}) is None


async def test_s3_purge_tenant_removes_map_entries_and_hot_memory():
    cache, storage, fixed, keymap = make(Synth())
    await cache.store_clip(A, text=LINE, audio=fake_wav(), fixed=True, **ARGS)
    await cache.store_clip(A, text="haan ji", audio=fake_wav("b"), fixed=False, **ARGS)
    await cache.store_clip(B, text=LINE, audio=fake_wav("c"), fixed=True, **ARGS)
    removed = await cache.purge_tenant(A)
    assert removed == 2
    cache.synth = None
    assert await cache.get_clip(A, text=LINE, **ARGS) is None  # hot memory cleared too
    assert await cache.get_clip(B, text=LINE, **ARGS) == fake_wav("c")
    assert not any(p.startswith(f"{A}/") for p in storage.files)  # encrypted objects removed as well


# ---- S4: tenant isolation -----------------------------------------------------------------------------------------
async def test_s4_other_tenant_cannot_fetch_the_clip():
    cache, *_ = make(Synth())
    await cache.store_clip(A, text=LINE, audio=fake_wav(), fixed=True, **ARGS)
    cache.synth = None
    assert await cache.get_clip(B, text=LINE, **ARGS) is None


async def test_s4_other_tenants_key_cannot_decrypt():
    crypto = ClipCrypto()
    blob = crypto.encrypt(A, fake_wav())
    assert crypto.decrypt(A, blob) == fake_wav()
    with pytest.raises(ClipCryptoError):
        crypto.decrypt(B, blob)


async def test_s4_tenant_is_in_key_and_path():
    cache, storage, fixed, keymap = make(Synth())
    await cache.store_clip(A, text="haan ji", audio=fake_wav(), fixed=False, **ARGS)
    key = cache_key(A, ARGS["script_version"], ARGS["voice"], ARGS["language"], ARGS["sample_rate"], "haan ji")
    assert key.startswith(f"tts:{A}:")
    assert list(storage.files) == [f"{A}/tts/{key}.enc"]


async def test_stored_bytes_are_encrypted():
    cache, storage, fixed, keymap = make(Synth())
    audio = fake_wav("plain")
    await cache.store_clip(A, text="haan ji", audio=audio, fixed=False, **ARGS)
    await cache.store_clip(A, text=LINE, audio=audio, fixed=True, **ARGS)
    blobs = list(storage.files.values()) + list(fixed.files.values())
    assert len(blobs) == 2
    for blob in blobs:
        assert blob != audio and b"AUDIO-PAYLOAD" not in blob


# ---- S5: zero-retention tenant --------------------------------------------------------------------------------------
async def test_s5_zero_retention_caches_only_fixed_lines_in_the_fixed_store():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth, zero_retention=lambda t: True)
    r1 = await cache.speak(A, text="haan ji", fixed=True, **ARGS)
    r2 = await cache.speak(A, text="Any other safe line", fixed=False, **ARGS)
    assert r1.stored is True and r2.stored is False and r2.audio is not None
    assert storage.files == {}  # nothing in the client's storage
    assert len(fixed.files) == 1


async def test_s5_zero_retention_store_clip_refuses_non_fixed():
    cache, storage, fixed, keymap = make(Synth(), zero_retention=lambda t: True)
    assert await cache.store_clip(A, text="Any other safe line", audio=fake_wav(), fixed=False, **ARGS) is False
    assert storage.files == {} and fixed.files == {}


async def test_s5_normal_tenant_non_fixed_safe_line_uses_tenant_storage():
    cache, storage, fixed, keymap = make(Synth())
    result = await cache.speak(A, text="Any other safe line", fixed=False, **ARGS)
    assert result.stored is True and len(storage.files) == 1 and fixed.files == {}
    again = await cache.speak(A, text="Any other safe line", fixed=False, **ARGS)
    assert again.cached is True


async def test_zero_retention_resolver_error_means_zero_retention():
    def boom(_t):
        raise RuntimeError("lookup failed")

    cache, storage, fixed, keymap = make(Synth(), zero_retention=boom)
    result = await cache.speak(A, text="Any other safe line", fixed=False, **ARGS)
    assert result.stored is False and storage.files == {}


# ---- S6: stale map, failed decrypt -----------------------------------------------------------------------------------
async def test_s6_map_points_to_deleted_file_is_a_miss_and_entry_is_removed(caplog):
    cache, storage, fixed, keymap = make(Synth())
    await cache.store_clip(A, text=LINE, audio=fake_wav(), fixed=True, **ARGS)
    fixed.files.clear()  # file deleted behind our back
    worker = rebuild(storage, fixed, keymap, Synth(forbid=True))
    assert await worker.get_clip(A, text=LINE, **ARGS) is None
    assert keymap.map == {}
    assert worker.stats["stale"] == 1


async def test_s6_corrupt_blob_is_a_miss_and_entry_is_removed():
    cache, storage, fixed, keymap = make(Synth())
    await cache.store_clip(A, text=LINE, audio=fake_wav(), fixed=True, **ARGS)
    for path in fixed.files:
        fixed.files[path] = b"not a valid token"
    worker = rebuild(storage, fixed, keymap, Synth(forbid=True))
    assert await worker.get_clip(A, text=LINE, **ARGS) is None
    assert keymap.map == {} and worker.stats["stale"] == 1


async def test_s6_speak_path_regenerates_after_a_stale_entry():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth)
    await cache.store_clip(A, text=LINE, audio=fake_wav("old"), fixed=True, **ARGS)
    fixed.files.clear()
    worker = rebuild(storage, fixed, keymap, synth)
    result = await worker.speak(A, text=LINE, fixed=True, **ARGS)
    assert result.audio == fake_wav(LINE[:6]) and result.cached is False and result.stored is True
    assert synth.calls == [LINE]


async def test_s6_storage_and_keymap_errors_never_raise():
    class Broken(FakeStorage):
        async def get(self, path):
            raise OSError("down")

    cache, storage, fixed, keymap = make(Synth(), fixed_storage=Broken())
    await cache.store_clip(A, text=LINE, audio=fake_wav(), fixed=True, **ARGS)  # put succeeds (hot memory too)
    worker = rebuild(storage, fixed, keymap, Synth(forbid=True))
    assert await worker.get_clip(A, text=LINE, **ARGS) is None


# ---- prerender --------------------------------------------------------------------------------------------------------
async def test_prerender_skips_and_reports_uncacheable_lines():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth)
    spec = ScriptSpec(
        A,
        "v1",
        {"hi": ["haan ji", "Price is 65 lakh", LINE], "bn": ["ঠিক আছে"]},
        [RenderTarget("voice-a", 16000), RenderTarget("voice-b", 8000)],
    )
    report = await cache.prerender_fixed_lines(spec)
    assert report.rendered == 6  # 3 cacheable lines x 2 voices
    assert [(s.text_index, s.language, s.reason) for s in report.skipped] == [(1, "hi", "not_cacheable")]
    assert "Price is 65 lakh" not in synth.calls


async def test_prerender_is_idempotent():
    synth = Synth()
    cache, *_ = make(synth)
    spec = ScriptSpec(A, "v1", {"hi": ["haan ji"]}, [RenderTarget("voice-a", 16000)])
    await cache.prerender_fixed_lines(spec)
    report = await cache.prerender_fixed_lines(spec)
    assert synth.calls == ["haan ji"] and report.rendered == 0 and report.already_cached == 1


# ---- Redis key map ---------------------------------------------------------------------------------------------------
async def test_redis_keymap_uses_90_day_expiry_and_tenant_index():
    from app.tts.adapters import RedisKeyMap

    client = FakeRedisClient()
    km = RedisKeyMap(client)
    key = f"tts:{A}:abc"
    await km.set(key, "fixed:fixed/abc.enc", 90 * 86400, A)
    assert await km.get(key) == "fixed:fixed/abc.enc"
    assert client.ex[key] == 90 * 86400
    assert await km.purge_tenant(A) == [key]
    assert await km.get(key) is None


async def test_redis_keymap_lock_is_set_nx():
    from app.tts.adapters import RedisKeyMap

    km = RedisKeyMap(FakeRedisClient())
    assert await km.try_lock("tts:x:1", 30) is True
    assert await km.try_lock("tts:x:1", 30) is False


async def test_render_is_skipped_when_another_worker_holds_the_lock():
    synth = Synth()
    cache, storage, fixed, keymap = make(synth)
    keymap.locked = {"tts-lock"}  # FakeKeyMap.try_lock refuses while this is non-empty
    await cache.get_clip(A, text=LINE, **ARGS)
    await cache.drain_renders()
    assert synth.calls == []


# ---- no call content in logs ------------------------------------------------------------------------------------------
async def test_no_log_line_contains_line_text(caplog):
    caplog.set_level(logging.DEBUG)
    secret = "SENTINEL-PHRASE-do-not-log"
    cache, storage, fixed, keymap = make(Synth())
    await cache.speak(A, text=secret, fixed=False, **ARGS)
    await cache.get_clip(A, text=secret, **ARGS)
    await cache.get_clip(B, text="Price is 65 lakh", **ARGS)
    fixed.files.clear()
    storage.files.clear()
    rebuild(storage, fixed, keymap).stats  # touch
    await rebuild(storage, fixed, keymap).get_clip(A, text=secret, **ARGS)
    await cache.purge_tenant(A)
    joined = " ".join(r.getMessage() for r in caplog.records)
    assert "SENTINEL" not in joined and "65 lakh" not in joined and "sentinel" not in joined


async def test_stats_count_hits_misses_and_chars():
    cache, *_ = make(Synth())
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)  # live render + store
    await cache.speak(A, text="haan ji", fixed=True, **ARGS)  # cached
    assert cache.stats["live_chars"] == len("haan ji")
    assert cache.stats["cached_chars"] == len("haan ji")
    assert cache.stats["hit"] >= 1 and cache.stats["miss"] >= 1
