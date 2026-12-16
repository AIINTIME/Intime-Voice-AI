"""Call-start latency, step 1: DB pool hardening and warm-up, one-session KB lookup, setup retry, parallel greeting
preparation, background recording, and the LIVEKIT_CALL_START_MS hook. Mock-based: no database, no LiveKit, no TTS."""

import asyncio
import json
import threading
import time
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy.exc import OperationalError

from app import database
from app.config import Settings, settings
from app.services import prompt_context


# ---------------------------------------------------------------------------------------------
# database.py: pool options, warm-up, keep-warm thread
# ---------------------------------------------------------------------------------------------
PG_URL = "postgresql+psycopg://u:p@db.example.com:5432/voice_ai_db_develop"


@pytest.fixture()
def no_dns(monkeypatch):
    monkeypatch.setattr(database, "_connect_args_forcing_ipv4", lambda url: {"hostaddr": "10.0.0.1"})


def test_engine_options_apply_pool_settings_and_keepalives(monkeypatch, no_dns):
    monkeypatch.setattr(settings, "db_pool_size", 3)
    monkeypatch.setattr(settings, "db_pool_max_overflow", 2)
    monkeypatch.setattr(settings, "db_pool_timeout_s", 5.0)
    monkeypatch.setattr(settings, "db_pool_recycle_s", 900)
    monkeypatch.setattr(settings, "db_tcp_keepalives_enabled", True)
    opts = database._engine_options(PG_URL)
    assert opts["pool_pre_ping"] is True  # was already on, must stay on
    assert (opts["pool_size"], opts["max_overflow"], opts["pool_timeout"], opts["pool_recycle"]) == (3, 2, 5.0, 900)
    assert opts["connect_args"]["hostaddr"] == "10.0.0.1"  # the IPv4 workaround is kept
    assert opts["connect_args"]["keepalives"] == 1 and opts["connect_args"]["keepalives_idle"] == 30


def test_engine_defaults_match_sqlalchemy_so_nothing_changes_until_tuned():
    assert (settings.db_pool_size, settings.db_pool_max_overflow, settings.db_pool_timeout_s) == (5, 10, 30.0)


def test_recycle_zero_and_keepalives_off_are_omitted(monkeypatch, no_dns):
    monkeypatch.setattr(settings, "db_pool_recycle_s", 0)
    monkeypatch.setattr(settings, "db_tcp_keepalives_enabled", False)
    opts = database._engine_options(PG_URL)
    assert "pool_recycle" not in opts and "keepalives" not in opts["connect_args"]


def test_non_postgres_url_gets_only_pre_ping():
    assert database._engine_options("sqlite:///:memory:") == {"pool_pre_ping": True}


class FakeEngine:
    """Records how many connections are open at once, to prove warm_connections holds them together."""

    def __init__(self, fail_on=None):
        self.open_now = 0
        self.peak = 0
        self.closed = 0
        self.executed = []
        self.fail_on = fail_on
        self.made = 0

    def connect(self):
        self.made += 1
        if self.fail_on == self.made:
            raise OSError("db down")
        engine = self
        engine.open_now += 1
        engine.peak = max(engine.peak, engine.open_now)

        class Conn:
            def execute(self, stmt):
                engine.executed.append(str(stmt))

            def close(self):
                engine.open_now -= 1
                engine.closed += 1

        return Conn()


def test_warm_connections_holds_all_at_once_then_returns_them(monkeypatch):
    fake = FakeEngine()
    monkeypatch.setattr(database, "engine", fake)
    assert database.warm_connections(2) == 2
    assert fake.peak == 2, "opened one after another would just reuse a single connection"
    assert fake.closed == 2 and fake.executed == ["SELECT 1", "SELECT 1"]


def test_warm_connections_never_raises_and_closes_what_it_opened(monkeypatch):
    fake = FakeEngine(fail_on=2)
    monkeypatch.setattr(database, "engine", fake)
    assert database.warm_connections(3) == 0  # fails open
    assert fake.closed == 1 and fake.open_now == 0


def test_keepwarm_thread_off_when_interval_is_zero():
    assert database.start_keepwarm_thread(interval_s=0) is False


def test_keepwarm_thread_starts_once_and_rewarms(monkeypatch):
    calls = []
    done = threading.Event()

    def fake_warm(count=None):
        calls.append(count)
        done.set()
        return 1

    monkeypatch.setattr(database, "warm_connections", fake_warm)
    monkeypatch.setattr(database, "_keepwarm_thread", None)
    try:
        assert database.start_keepwarm_thread(interval_s=0.01, count=2) is True
        assert database.start_keepwarm_thread(interval_s=0.01, count=2) is False  # second call does nothing
        assert done.wait(2.0) and calls[0] == 2
    finally:
        database.stop_keepwarm_thread()
        database._keepwarm_thread.join(2.0)
        monkeypatch.setattr(database, "_keepwarm_thread", None)


# ---------------------------------------------------------------------------------------------
# KB lookup: reuse the call's session
# ---------------------------------------------------------------------------------------------
def test_kb_lookup_with_a_given_session_opens_no_second_one_and_leaves_it_open():
    db = MagicMock()
    db.get.return_value = SimpleNamespace(tenant_id=uuid.uuid4())
    db.scalars.return_value.all.return_value = ["c1"]
    with patch.object(prompt_context, "SessionLocal") as session_local:
        out = prompt_context.get_agent_kb_collection_ids(uuid.uuid4(), "call", db)
    assert out == ["c1"]
    session_local.assert_not_called()
    db.close.assert_not_called()


def test_kb_lookup_failure_on_a_shared_session_rolls_back_and_returns_empty():
    db = MagicMock()
    db.get.side_effect = RuntimeError("boom")
    assert prompt_context.get_agent_kb_collection_ids(uuid.uuid4(), "call", db) == []
    db.rollback.assert_called_once()  # a failed query must not poison the call's session
    db.close.assert_not_called()


def test_kb_lookup_without_a_session_still_opens_and_closes_its_own():
    own = MagicMock()
    own.get.return_value = None
    own.scalars.return_value.all.return_value = []
    with patch.object(prompt_context, "SessionLocal", return_value=own):
        assert prompt_context.get_agent_kb_collection_ids(uuid.uuid4()) == []
    own.close.assert_called_once()


# ---------------------------------------------------------------------------------------------
# worker.py
# ---------------------------------------------------------------------------------------------
pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
worker = pytest.importorskip("app.livekit.worker")
agent_session = pytest.importorskip("app.livekit.agent_session")


def test_warm_database_is_off_by_default(monkeypatch):
    # The code default is checked on the class, so a local .env that switches warm-up on cannot affect this test.
    assert Settings.model_fields["db_warmup_enabled"].default is False
    monkeypatch.setattr(settings, "db_warmup_enabled", False)
    with patch.object(worker.database, "warm_connections") as warm:
        assert worker.warm_database() == 0
    warm.assert_not_called()


def test_warm_database_warms_then_starts_keepwarm(monkeypatch):
    monkeypatch.setattr(settings, "db_warmup_enabled", True)
    with patch.object(worker.database, "warm_connections", return_value=2) as warm, patch.object(
        worker.database, "start_keepwarm_thread"
    ) as keep:
        assert worker.warm_database() == 2
    warm.assert_called_once()
    keep.assert_called_once()


def test_warm_database_failure_does_not_start_keepwarm(monkeypatch):
    monkeypatch.setattr(settings, "db_warmup_enabled", True)
    with patch.object(worker.database, "warm_connections", return_value=0), patch.object(
        worker.database, "start_keepwarm_thread"
    ) as keep:
        assert worker.warm_database() == 0
    keep.assert_not_called()


def test_warm_database_never_waits_past_its_timeout(monkeypatch):
    monkeypatch.setattr(settings, "db_warmup_enabled", True)
    monkeypatch.setattr(settings, "db_warmup_timeout_s", 0.1)
    release = threading.Event()
    with patch.object(worker.database, "warm_connections", side_effect=lambda: release.wait(5) and 2), patch.object(
        worker.database, "start_keepwarm_thread"
    ) as keep:
        started = time.monotonic()
        assert worker.warm_database() == 0
        assert time.monotonic() - started < 1.0, "an unreachable database must not stall prewarm"
    release.set()
    keep.assert_not_called()


def _outbound_ctx():
    ctx = MagicMock()
    ctx.job.metadata = None
    ctx.room.name = "call-x"
    return ctx


def _db_with(call):
    db = MagicMock()
    db.get.return_value = call
    return db


def test_setup_retries_once_on_a_dropped_connection():
    call_id = uuid.uuid4()
    call = MagicMock(contact_id=None, agent_id=uuid.uuid4(), ad_hoc_caller_phone=None, ad_hoc_caller_name=None)
    broken = MagicMock()
    broken.get.side_effect = OperationalError("select", {}, Exception("server closed the connection"))
    fresh = _db_with(call)
    with patch.object(worker, "SessionLocal", side_effect=[broken, fresh]) as session_local:
        db, got_id, agent_row, *_ = worker._resolve_call_setup(_outbound_ctx(), call_id)
    assert session_local.call_count == 2
    broken.close.assert_called_once()
    assert db is fresh and got_id == call_id and agent_row is not None


def test_setup_retries_only_once():
    broken = [MagicMock(), MagicMock(), MagicMock()]
    for b in broken:
        b.get.side_effect = OperationalError("select", {}, Exception("down"))
    with patch.object(worker, "SessionLocal", side_effect=broken) as session_local:
        db, got_id, agent_row, *_ = worker._resolve_call_setup(_outbound_ctx(), uuid.uuid4())
    assert session_local.call_count == 2  # original + exactly one retry
    assert agent_row is None


def test_setup_does_not_retry_a_non_connection_error():
    broken = MagicMock()
    broken.get.side_effect = ValueError("bad row")
    with patch.object(worker, "SessionLocal", return_value=broken) as session_local:
        _, _, agent_row, *_ = worker._resolve_call_setup(_outbound_ctx(), uuid.uuid4())
    assert session_local.call_count == 1 and agent_row is None


def test_setup_does_not_retry_the_inbound_path_that_creates_the_call_row():
    ctx = MagicMock()
    ctx.job.metadata = json.dumps({"routing_rule_id": str(uuid.uuid4())})
    ctx.room.name = "call-in-abc"
    ctx.room.remote_participants = {}
    broken = MagicMock()
    with patch.object(worker, "SessionLocal", return_value=broken) as session_local, patch.object(
        worker, "_create_inbound_call", side_effect=OperationalError("insert", {}, Exception("down"))
    ):
        _, _, agent_row, *_ = worker._resolve_call_setup(ctx, None)
    assert session_local.call_count == 1, "a retry after the insert could create a second Call row"
    assert agent_row is None


# --- greeting preparation ---
def _row(**o):
    base = dict(welcome_message="Hello, this is Priya from INTIME.")
    base.update(o)
    return SimpleNamespace(**base)


async def test_greeting_prep_outbound_starts_a_task_with_no_grace(monkeypatch):
    monkeypatch.setattr(settings, "greeting_presynth_enabled", True)
    stub = AsyncMock(return_value=("t", None))
    with patch.object(worker, "prepare_opening_greeting", stub):
        task, grace = worker._start_greeting_prep(object(), _row(), "c", outbound=True)
        assert task is not None and grace == 0.0
        await task


async def test_greeting_prep_inbound_static_gets_the_short_grace(monkeypatch):
    monkeypatch.setattr(settings, "greeting_cache_enabled", True)
    stub = AsyncMock(return_value=("t", None))
    with patch.object(worker, "prepare_opening_greeting", stub):
        task, grace = worker._start_greeting_prep(object(), _row(), "c", outbound=False)
        assert task is not None and grace == 0.3
        await task


async def test_greeting_prep_inbound_dynamic_greeting_is_not_prepared(monkeypatch):
    monkeypatch.setattr(settings, "greeting_cache_enabled", True)
    task, grace = worker._start_greeting_prep(object(), _row(welcome_message="Hi {{name}}"), "c", outbound=False)
    assert task is None and grace == 0.0


async def test_greeting_prep_failure_is_swallowed(monkeypatch):
    monkeypatch.setattr(settings, "greeting_presynth_enabled", True)
    with patch.object(worker.greeting_audio, "is_static_greeting", side_effect=RuntimeError("x")):
        assert worker._start_greeting_prep(object(), _row(), "c", outbound=True) == (None, 0.0)


# --- background recording ---
async def test_settle_recording_returns_the_egress_id_when_done():
    async def ok():
        return "egress-1"

    task = asyncio.create_task(ok())
    assert await worker._settle_recording(task, "c") == "egress-1"


async def test_settle_recording_waits_for_a_start_still_in_flight():
    async def slowish():
        await asyncio.sleep(0.05)
        return "egress-2"

    assert await worker._settle_recording(asyncio.create_task(slowish()), "c", timeout_s=2.0) == "egress-2"


async def test_settle_recording_gives_up_cancels_and_never_raises_on_a_stuck_start():
    async def stuck():
        await asyncio.sleep(30)

    task = asyncio.create_task(stuck())
    assert await worker._settle_recording(task, "c", timeout_s=0.05) is None
    await asyncio.sleep(0)
    assert task.cancelled()


async def test_settle_recording_a_failed_start_means_no_recording_not_a_crash():
    async def boom():
        raise RuntimeError("egress api down")

    task = asyncio.create_task(boom())
    await asyncio.sleep(0)
    assert await worker._settle_recording(task, "c") is None


async def test_timed_recording_start_notes_when_it_finished(monkeypatch):
    monkeypatch.setattr(worker, "start_call_recording", AsyncMock(return_value="egress-3"))
    timing: dict = {}
    t0 = time.monotonic() - 1.0
    assert await worker._timed_recording_start("room", "c", t0, timing) == "egress-3"
    assert timing["ready_s"] >= 1.0


async def test_recording_start_does_not_block_the_greeting_path():
    """The point of the change: a slow egress API must not hold anything up while it is a background task."""
    started = asyncio.Event()

    async def slow_egress(*_a):
        started.set()
        await asyncio.sleep(30)

    with patch.object(worker, "start_call_recording", slow_egress):
        task = asyncio.create_task(worker._timed_recording_start("room", "c", time.monotonic(), {}))
        await started.wait()
        t = time.monotonic()
        await asyncio.wait({task}, timeout=0.05)  # the bounded wait the entrypoint uses
        assert time.monotonic() - t < 0.5 and not task.done()
        task.cancel()


# --- LIVEKIT_CALL_START_MS hook on the greeting ---
class _Session:
    def __init__(self, order):
        self.order = order

    def say(self, text, **kw):
        self.order.append("say")
        handle = MagicMock()
        handle.wait_for_playout = AsyncMock()
        return handle


async def test_on_started_runs_right_before_the_greeting_is_handed_to_the_session():
    order: list[str] = []
    with patch.object(agent_session, "resolve_greeting_text", AsyncMock(return_value="Hello")):
        await agent_session.speak_protected_greeting(
            _Session(order), _row(), "c", on_started=lambda: order.append("on_started")
        )
    assert order == ["on_started", "say"]


async def test_a_failing_on_started_never_stops_the_greeting():
    order: list[str] = []

    def boom():
        raise RuntimeError("logging broke")

    with patch.object(agent_session, "resolve_greeting_text", AsyncMock(return_value="Hello")):
        text = await agent_session.speak_protected_greeting(_Session(order), _row(), "c", on_started=boom)
    assert text == "Hello" and order == ["say"]


# --- the real entrypoint, in both modes, with every outside call mocked ---
async def _run_entrypoint(monkeypatch, parallel: bool, destination=("platform", None)):
    monkeypatch.setattr(settings, "call_start_parallel_enabled", parallel)
    monkeypatch.setattr(settings, "recording_start_max_wait_s", 0.5)
    order: list[str] = []
    seen: dict = {}
    call_id = uuid.uuid4()
    db = MagicMock()
    agent_row = MagicMock(welcome_message="Hello, this is Priya from INTIME.", caller_silence_timeout_s=10)

    handlers: dict = {}
    ctx = MagicMock()
    ctx.connect = AsyncMock()
    ctx.room.name = f"call-{call_id}"
    ctx.room.on.side_effect = lambda event, fn: handlers.__setitem__(event, fn)
    ctx.proc.userdata = {"vad": object()}

    session = MagicMock()

    async def session_start(*a, **kw):
        order.append("session_start")

    session.start = session_start

    def kb(*args):
        order.append("kb")
        seen["kb_args"] = args
        return []

    def build_agent(*a, **kw):
        order.append("build_agent")
        return MagicMock()

    def start_prep(agent, row, cid, outbound):
        order.append("greeting_prep")
        return None, 0.0

    async def start_recording(room_name, cid, key=None, own=None):
        order.append("recording_start")
        seen["rec_key_given"] = key
        seen["rec_own_given"] = own
        seen["rec_started"] = True
        await asyncio.sleep(0)
        return "egress-1"

    async def speak(sess, row, cid, **kw):
        order.append("speak")
        seen["on_started"] = kw.get("on_started")
        if kw.get("on_started"):
            kw["on_started"]()
        return "Hello"

    async def silence_watch(*a, **kw):
        handlers["disconnected"]()  # the call ends as soon as the conversation loop starts
        await asyncio.sleep(30)

    finalize = MagicMock()
    stop = AsyncMock()
    with patch.object(worker, "_resolve_call_setup", return_value=(db, call_id, agent_row, "+911", False, "Asha")), patch.object(
        worker, "build_session", return_value=session
    ), patch.object(worker, "attach_call_diagnostics"), patch.object(
        worker, "get_agent_kb_collection_ids", side_effect=kb
    ), patch.object(worker, "build_agent", side_effect=build_agent), patch.object(
        worker, "build_noise_cancellation", return_value=None
    ), patch.object(worker, "_start_greeting_prep", side_effect=start_prep), patch.object(
        worker, "start_call_recording", start_recording
    ), patch.object(worker, "stop_call_recording", stop), patch.object(
        worker, "s3_recording_object_key", return_value="rec/key.mp3"
    ), patch.object(worker, "s3_recording_destination", side_effect=destination if isinstance(destination, Exception) else None, return_value=None if isinstance(destination, Exception) else destination), patch.object(worker, "build_background_audio", return_value=None), patch.object(
        worker, "record_conversation_transcript"
    ), patch.object(worker, "speak_protected_greeting", speak), patch.object(
        worker, "watch_caller_silence", silence_watch
    ), patch.object(worker, "finalize_livekit_call", finalize), patch.object(
        worker.greeting_audio, "wait_for_callee_answer", AsyncMock(return_value=True)
    ):
        await worker.entrypoint(ctx)
    return order, seen, call_id, db, finalize, stop


async def test_entrypoint_serial_mode_keeps_the_original_order(monkeypatch):
    order, seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=False)
    assert order.index("build_agent") < order.index("session_start") < order.index("recording_start") < order.index("speak")
    assert order.index("session_start") < order.index("greeting_prep")  # prepared after session start, as before
    assert len(seen["kb_args"]) == 1  # its own short-lived session, exactly as before
    stop.assert_awaited_once_with("egress-1", call_id)
    assert finalize.call_args.kwargs["recording_object_key"] == "rec/key.mp3"
    assert seen["rec_key_given"] == "rec/key.mp3"  # the egress writes to the very key stored on the call row


async def test_entrypoint_on_custom_storage_records_to_the_companys_bucket_and_marks_the_call(monkeypatch):
    own = MagicMock(name="own_storage")
    order, seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=False, destination=("custom", own))
    assert seen["rec_own_given"] is own  # the egress is told to upload with the company's own AWS keys
    assert finalize.call_args.kwargs["recording_storage"] == "custom"
    assert finalize.call_args.kwargs["recording_object_key"] == "rec/key.mp3"


async def test_entrypoint_records_nothing_when_the_companys_own_storage_cannot_be_read_and_never_falls_back(monkeypatch):
    order, seen, call_id, db, finalize, stop = await _run_entrypoint(
        monkeypatch, parallel=False, destination=RuntimeError("own storage unreadable")
    )
    assert "rec_started" not in seen  # no egress at all: not to the company's bucket, not to ours
    assert finalize.call_args.kwargs["recording_object_key"] is None
    assert "speak" in order  # the call itself goes on


async def test_entrypoint_parallel_mode_reorders_but_keeps_recording_and_the_kb_lookup_correct(monkeypatch, caplog):
    import logging

    caplog.set_level(logging.INFO, logger="livekit_worker")
    order, seen, call_id, db, finalize, stop = await _run_entrypoint(monkeypatch, parallel=True)
    # recording runs during setup; the greeting is prepared as soon as the agent exists, before the session starts
    assert order.index("recording_start") < order.index("build_agent")
    assert order.index("build_agent") < order.index("greeting_prep") < order.index("session_start") < order.index("speak")
    assert seen["kb_args"][2] is db, "the KB lookup must reuse the call's own session"
    # the background recording is still tracked, stopped and stored on the Call row
    stop.assert_awaited_once_with("egress-1", call_id)
    assert finalize.call_args.kwargs["recording_object_key"] == "rec/key.mp3"
    # the call-start line is logged, once, with the mode and the recording state
    lines = [r.getMessage() for r in caplog.records if "LIVEKIT_CALL_START_MS" in r.getMessage()]
    assert len(lines) == 1 and "parallel=True" in lines[0] and "recording=ready_at_" in lines[0]


async def test_a_recording_start_that_raises_is_settled_as_no_recording(monkeypatch):
    async def boom(*_a):
        raise RuntimeError("egress down")

    monkeypatch.setattr(worker, "start_call_recording", boom)
    task = asyncio.create_task(worker._timed_recording_start("room", "c", time.monotonic(), {}))
    await asyncio.sleep(0)
    assert await worker._settle_recording(task, "c") is None


def test_parallel_start_and_warmup_are_off_by_default():
    # Code defaults, read from the class so a local .env cannot change the result.
    fields = Settings.model_fields
    assert fields["call_start_parallel_enabled"].default is False
    assert fields["db_warmup_enabled"].default is False
    assert fields["recording_start_max_wait_s"].default == 0.5
