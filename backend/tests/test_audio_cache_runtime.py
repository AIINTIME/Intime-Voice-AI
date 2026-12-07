"""H12: the factory returns None unless the cache is on and fully configured, and treats tenants as zero-retention for now."""

from __future__ import annotations

import pytest

from app.config import settings
from app.tts import runtime


@pytest.fixture(autouse=True)
def _reset():
    runtime.reset_for_tests()
    yield
    runtime.reset_for_tests()


def test_off_by_default_returns_none():
    assert settings.audio_cache_enabled is False
    assert runtime.get_audio_cache() is None


def test_on_without_s3_returns_none(monkeypatch):
    monkeypatch.setattr(settings, "audio_cache_enabled", True)
    monkeypatch.setattr(settings, "pii_encryption_master_key", "k")
    monkeypatch.setattr(runtime.s3_storage, "is_configured", lambda: False)
    assert runtime.build_audio_cache() is None


def test_on_without_master_key_returns_none(monkeypatch):
    monkeypatch.setattr(settings, "audio_cache_enabled", True)
    monkeypatch.setattr(settings, "pii_encryption_master_key", None)
    monkeypatch.setattr(runtime.s3_storage, "is_configured", lambda: True)
    assert runtime.build_audio_cache() is None


def test_fully_configured_builds_one_shared_cache(monkeypatch):
    monkeypatch.setattr(settings, "audio_cache_enabled", True)
    monkeypatch.setattr(settings, "pii_encryption_master_key", "k")
    monkeypatch.setattr(runtime.s3_storage, "is_configured", lambda: True)
    cache = runtime.get_audio_cache()
    assert cache is not None and runtime.get_audio_cache() is cache


async def test_every_tenant_is_zero_retention_until_a_flag_exists(monkeypatch):
    monkeypatch.setattr(settings, "audio_cache_enabled", True)
    monkeypatch.setattr(settings, "pii_encryption_master_key", "k")
    monkeypatch.setattr(runtime.s3_storage, "is_configured", lambda: True)
    cache = runtime.build_audio_cache()
    assert cache._is_zero_retention("any-tenant") is True
