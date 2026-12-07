"""H12: the worker starts the audio cache handle after the agent is built, ends it with the call, and never lets it break a call.
Runs the real worker.entrypoint with every outside call mocked (same harness as test_call_start_latency)."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")

from app.tts import call_audio as call_audio_module
from tests.test_call_start_latency import _run_entrypoint


class _Handle:
    def __init__(self):
        self.finished = 0

    def finish(self):
        self.finished += 1
        return {}


@pytest.mark.parametrize("parallel", [False, True])
async def test_handle_is_started_for_the_call_and_finished_once(monkeypatch, parallel):
    handle = _Handle()
    seen = {}

    def fake_start(agent_row, tts, call_id, **kw):
        seen.update(agent_row=agent_row, tts=tts, call_id=call_id)
        return handle

    monkeypatch.setattr(call_audio_module, "start_call_audio", fake_start)
    order, _seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=parallel)
    assert seen["call_id"] == call_id and seen["tts"] is not None
    assert handle.finished == 1
    assert order.index("build_agent") < order.index("session_start")  # the handle exists before the call starts speaking
    finalize.assert_called_once()  # the call still finalised normally


async def test_a_handle_that_fails_to_start_never_breaks_the_call(monkeypatch):
    def boom(*a, **kw):
        raise RuntimeError("cache down")

    monkeypatch.setattr(call_audio_module, "start_call_audio", boom)
    order, _seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=False)
    assert "speak" in order
    finalize.assert_called_once()


async def test_no_handle_when_the_cache_is_off_and_the_call_is_unchanged(monkeypatch):
    # flag off (the default): start_call_audio returns None, nothing is attached, nothing to finish
    from app.config import settings

    monkeypatch.setattr(settings, "audio_cache_enabled", False)
    order, _seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=False)
    assert "speak" in order
    finalize.assert_called_once()


async def test_a_handle_whose_finish_raises_never_breaks_call_end(monkeypatch):
    class Bad(_Handle):
        def finish(self):
            raise RuntimeError("log failed")

    monkeypatch.setattr(call_audio_module, "start_call_audio", lambda *a, **kw: Bad())
    order, _seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=False)
    finalize.assert_called_once()
    stop.assert_awaited_once()
