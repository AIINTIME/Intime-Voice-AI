"""Real behavioral tests for the caller-silence timer bug fix (2026-10-01): the timer previously
only tracked the CALLER's speaking state, so it kept ticking through the agent's own speaking/
thinking turns and could fire mid-conversation even though the caller was actively engaged.
"""

import asyncio

import pytest

agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


class _FakeSession:
    """Mimics AgentSession.on()'s real behavior closely enough to drive the two event handlers
    watch_caller_silence registers, without needing a real LiveKit session."""

    def __init__(self):
        self._handlers: dict[str, list] = {}
        self.said: list[str] = []

    def on(self, event, handler):
        self._handlers.setdefault(event, []).append(handler)

    def emit(self, event, old_state, new_state):
        ev = type("Ev", (), {"old_state": old_state, "new_state": new_state})()
        for handler in self._handlers.get(event, []):
            handler(ev)

    def say(self, text, allow_interruptions=False):
        self.said.append(text)
        handle = type("Handle", (), {})()

        async def wait_for_playout():
            return None

        handle.wait_for_playout = wait_for_playout
        return handle


class _FakeRoom:
    def __init__(self):
        self.disconnected = False

    async def disconnect(self):
        self.disconnected = True


async def _start_watchdog(session, room, timeout_s):
    task = asyncio.create_task(agent_session.watch_caller_silence(session, room, "call-1", timeout_s))
    await asyncio.sleep(0)  # let the task actually start and register its event handlers before emitting
    return task


async def _stop(task):
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


async def test_clock_pauses_while_agent_is_speaking_longer_than_timeout():
    """The real bug: an agent turn longer than the configured timeout must NOT trigger a false
    reprompt — previously it did, since only the caller's own state was tracked."""
    session = _FakeSession()
    room = _FakeRoom()

    task = await _start_watchdog(session, room, timeout_s=1.0)
    # Agent starts speaking immediately (a long turn) — simulate it lasting longer than the
    # 1.0s test timeout while never going back to "listening".
    session.emit("agent_state_changed", "listening", "speaking")
    await asyncio.sleep(1.6)
    await _stop(task)

    assert session.said == [], "reprompt must not fire while the agent itself is still talking"


async def test_clock_starts_fresh_once_agent_finishes_and_caller_stays_silent():
    session = _FakeSession()
    room = _FakeRoom()

    task = await _start_watchdog(session, room, timeout_s=1.0)
    session.emit("agent_state_changed", "initializing", "speaking")
    await asyncio.sleep(0.3)
    # Agent finishes talking — now it's genuinely the caller's turn.
    session.emit("agent_state_changed", "speaking", "listening")
    # The watchdog polls once per second from task start (not from this reset), so wait past the
    # next full poll tick after the 1.0s timeout has genuinely elapsed since listening_since.
    await asyncio.sleep(2.2)
    await _stop(task)

    assert session.said == ["Hello, are you still there?"]


async def test_caller_speaking_resets_the_clock():
    session = _FakeSession()
    room = _FakeRoom()

    task = await _start_watchdog(session, room, timeout_s=1.0)
    session.emit("agent_state_changed", "initializing", "listening")
    await asyncio.sleep(0.5)
    session.emit("user_state_changed", "listening", "speaking")  # caller responds in time
    await asyncio.sleep(0.8)  # total elapsed > 1.0s, but caller spoke partway through
    await _stop(task)

    assert session.said == [], "a caller who spoke before the timeout must not get reprompted"


def test_all_async_checks():
    asyncio.run(test_clock_pauses_while_agent_is_speaking_longer_than_timeout())
    asyncio.run(test_clock_starts_fresh_once_agent_finishes_and_caller_stays_silent())
    asyncio.run(test_caller_speaking_resets_the_clock())
