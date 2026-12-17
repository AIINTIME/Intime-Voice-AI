"""Data retention for calls (app/services/call_retention.py, app/services/retention_marker.py, task retention.cleanup_expired_records).

Runs the real job code on in-memory SQLite with a fake S3 deleter: no network, no real bucket, no Redis. The PostgreSQL-only parts (the
advisory lock) are tested with a fake engine; the partial-index text is checked against the migration."""

import importlib.util
import json
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from sqlalchemy import ARRAY, DefaultClause, MetaData, create_engine, text  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import Settings, settings  # noqa: E402
from app.models.call import Call  # noqa: E402
from app.services import call_retention, retention_marker, s3_storage  # noqa: E402

NOW = datetime(2026, 12, 16, 11, 0, 0, tzinfo=timezone.utc)
ACME = uuid.UUID("00000000-0000-0000-0000-0000000000a1")  # 30 days
BETA = uuid.UUID("00000000-0000-0000-0000-0000000000b2")  # 60 days
GAMMA = uuid.UUID("00000000-0000-0000-0000-0000000000c3")  # no policy row: 90 days


@compiles(ARRAY, "sqlite")
def _array_as_text(type_, compiler, **kw):  # the tests never read this column
    return "TEXT"


@pytest.fixture(autouse=True)
def _arrays_on_sqlite(monkeypatch):
    monkeypatch.setattr(ARRAY, "bind_processor", lambda self, dialect: (lambda v: None if v is None else json.dumps(v)))
    monkeypatch.setattr(ARRAY, "result_processor", lambda self, dialect, coltype: (lambda v: None if v is None else json.loads(v)))


def _lenient(col):
    if col.server_default is None or not hasattr(col.server_default, "arg"):
        return
    arg = str(col.server_default.arg)
    if "gen_random_uuid" in arg:
        col.server_default = None
    elif "::" in arg:
        col.server_default = DefaultClause(text(re.sub(r"::\w+", "", arg)))


class FakeS3:
    """Stands in for s3_storage.delete_platform_recordings: remembers every key it was asked to delete."""

    def __init__(self, fail=()):
        self.fail = set(fail)
        self.calls: list[list[str]] = []

    def __call__(self, keys, client=None):
        self.calls.append(list(keys))
        failed = {k: "InternalError" for k in keys if k in self.fail}
        return {k for k in keys if k not in failed}, failed


@pytest.fixture
def world(monkeypatch):
    """A database with `calls` and the Super Admin's policy table (Acme 30 days, Beta 60, Gamma none), and a fake S3."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    copy = Call.__table__.to_metadata(md)
    for col in copy.columns:
        _lenient(col)
    for fk in list(copy.foreign_key_constraints):
        for el in fk.elements:
            el.parent.foreign_keys.discard(el)
            copy.foreign_keys.discard(el)
        copy.constraints.discard(fk)
    md.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE sa_tenant_data_retention (tenant_id TEXT PRIMARY KEY, retention_days INTEGER NOT NULL)"))
        conn.execute(text("INSERT INTO sa_tenant_data_retention VALUES (:t, 30)"), {"t": ACME.hex})
        conn.execute(text("INSERT INTO sa_tenant_data_retention VALUES (:t, 60)"), {"t": BETA.hex})
    maker = sessionmaker(bind=engine)
    monkeypatch.setattr(call_retention, "SessionLocal", maker)
    monkeypatch.setattr(call_retention, "engine", engine)
    s3 = FakeS3()
    monkeypatch.setattr(s3_storage, "delete_platform_recordings", s3)
    return SimpleNamespace(engine=engine, maker=maker, s3=s3)


def _add(world, tenant, days_ago, *, transcript="turns", key="voiceai-kb-documents/t/x.mp3", storage="platform", ended=True, call_id=None, **extra):
    when = NOW - timedelta(days=days_ago)
    new_id = call_id or uuid.uuid4()
    call = Call(
        id=new_id,
        tenant_id=tenant,
        direction="inbound",
        started_at=when - timedelta(minutes=5),
        ended_at=when if ended else None,
        disposition="completed",
        breach_tags=[],
        transcript=[{"role": "user", "content": "hello"}] if transcript == "turns" else transcript,
        recording_url=key,
        recording_storage=storage,
        **extra,
    )
    with world.maker() as s:
        s.add(call)
        s.commit()
    return new_id


def _row(world, call_id):
    with world.maker() as s:
        c = s.get(Call, call_id)
        return SimpleNamespace(
            transcript=c.transcript, recording_url=c.recording_url, recording_storage=c.recording_storage,
            extracted_data=c.extracted_data, evaluation_result=c.evaluation_result, session_events=c.session_events, lead_reason=c.lead_reason,
        )


def _run(world, **kw):
    kw.setdefault("dry_run", False)
    kw.setdefault("now", NOW)
    return call_retention.cleanup_expired_calls(**kw)


# ---- the rule ---------------------------------------------------------------------------------------------------------------------


def test_a_call_past_its_days_is_cleaned_and_a_newer_one_is_not(world):
    old = _add(world, ACME, 31)
    fresh = _add(world, ACME, 29)
    result = _run(world)
    assert result.status == "done" and result.processed == 1
    assert _row(world, old).transcript == "deleted_under30days_rule"
    assert _row(world, old).recording_url == "deleted_under30days_rule"
    assert isinstance(_row(world, fresh).transcript, list)
    assert _row(world, fresh).recording_url == "voiceai-kb-documents/t/x.mp3"
    assert world.s3.calls == [["voiceai-kb-documents/t/x.mp3"]]


def test_the_edge_exactly_the_days_is_the_first_cleaned_moment(world):
    just_inside = _add(world, ACME, 29.99)
    on_the_line = _add(world, ACME, 30.01)
    _run(world)
    assert isinstance(_row(world, just_inside).transcript, list)
    assert _row(world, on_the_line).transcript == "deleted_under30days_rule"


def test_each_company_uses_its_own_days_and_no_row_means_90(world):
    acme = _add(world, ACME, 45)
    beta_young = _add(world, BETA, 45)
    beta_old = _add(world, BETA, 61)
    gamma_young = _add(world, GAMMA, 89)
    gamma_old = _add(world, GAMMA, 91)
    _run(world)
    assert _row(world, acme).transcript == "deleted_under30days_rule"
    assert isinstance(_row(world, beta_young).transcript, list)
    assert _row(world, beta_old).transcript == "deleted_under60days_rule"
    assert isinstance(_row(world, gamma_young).transcript, list)
    assert _row(world, gamma_old).transcript == "deleted_under90days_rule"
    assert _row(world, gamma_old).recording_url == "deleted_under90days_rule"


def test_a_recording_in_the_company_own_bucket_is_left_but_its_transcript_is_cleaned(world):
    call = _add(world, BETA, 100, storage="custom", key="their/own/key.mp3")
    result = _run(world)
    assert world.s3.calls == []  # not a single S3 request: not ours to delete
    assert _row(world, call).transcript == "deleted_under60days_rule"
    assert _row(world, call).recording_url == "their/own/key.mp3"
    assert result.transcripts == 1 and result.recordings == 0


def test_the_rule_follows_where_the_file_sits_not_the_company_current_choice(world):
    # Same company, one call recorded in our bucket (Managed era) and one in its own (Custom era): only the first is deleted.
    ours = _add(world, ACME, 40, storage="platform", key="ours.mp3")
    theirs = _add(world, ACME, 40, storage="custom", key="theirs.mp3")
    _run(world)
    assert world.s3.calls == [["ours.mp3"]]
    assert _row(world, ours).recording_url == "deleted_under30days_rule"
    assert _row(world, theirs).recording_url == "theirs.mp3"
    assert _row(world, theirs).transcript == "deleted_under30days_rule"


def test_a_call_with_no_transcript_or_no_recording_is_handled_without_inventing_text(world):
    no_transcript = _add(world, ACME, 40, transcript=None, key="a.mp3")
    no_recording = _add(world, ACME, 40, key=None)
    _run(world)
    assert _row(world, no_transcript).transcript is None  # nothing was there, no text is written over nothing
    assert _row(world, no_transcript).recording_url == "deleted_under30days_rule"
    assert _row(world, no_recording).transcript == "deleted_under30days_rule"
    assert _row(world, no_recording).recording_url is None


def test_a_call_that_never_recorded_an_end_is_aged_from_its_start(world):
    stuck = _add(world, ACME, 40, ended=False)
    live_looking = _add(world, ACME, 0.01, ended=False)
    _run(world)
    assert _row(world, stuck).transcript == "deleted_under30days_rule"
    assert isinstance(_row(world, live_looking).transcript, list)


def test_the_four_analysis_fields_become_the_same_text(world):
    call = _add(
        world, ACME, 40,
        extracted_data={"name": "Rahul", "loan": "5 lakh"}, evaluation_result={"overallPass": True, "criteria": []},
        session_events=[{"id": 1, "type": "turn"}], lead_reason="asked about the rate twice",
    )
    result = _run(world)
    row = _row(world, call)
    for value in (row.transcript, row.recording_url, row.extracted_data, row.evaluation_result, row.session_events, row.lead_reason):
        assert value == "deleted_under30days_rule"
    assert result.transcripts == 1 and result.analysis_fields == 4 and result.recordings == 1
    assert result.tenants[str(ACME)].analysis_fields == 4


def test_an_empty_analysis_field_stays_empty_and_only_the_filled_ones_change(world):
    call = _add(world, BETA, 70, extracted_data={"a": 1})  # no evaluation, no session events, no lead reason
    result = _run(world)
    row = _row(world, call)
    assert row.extracted_data == "deleted_under60days_rule"
    assert row.evaluation_result is None and row.session_events is None and row.lead_reason is None
    assert result.analysis_fields == 1


def test_a_call_whose_only_real_data_is_an_analysis_field_is_still_found(world):
    # transcript already cleaned, recording in the company's own bucket: only extracted_data still holds the conversation.
    call = _add(world, ACME, 40, transcript="deleted_under30days_rule", storage="custom", key="own.mp3", extracted_data={"name": "Rahul"})
    result = _run(world)
    assert result.processed == 1 and world.s3.calls == []
    assert _row(world, call).extracted_data == "deleted_under30days_rule"
    assert _run(world).processed == 0  # and it is not found again


def test_a_fresh_call_keeps_all_of_its_analysis_fields(world):
    call = _add(world, ACME, 5, extracted_data={"name": "Rahul"}, lead_reason="warm", session_events=[{"id": 1}], evaluation_result={"overallPass": True})
    _run(world)
    row = _row(world, call)
    assert row.extracted_data == {"name": "Rahul"} and row.lead_reason == "warm" and row.session_events == [{"id": 1}]
    assert row.evaluation_result == {"overallPass": True}


def test_what_is_not_data_about_the_conversation_is_not_touched(world):
    call = _add(world, ACME, 40, extracted_data={"name": "Rahul"})
    with world.maker() as s:
        c = s.get(Call, call)
        c.duration_sec = 61
        c.lead_temperature = "hot"
        s.commit()
    _run(world)
    with world.maker() as s:
        c = s.get(Call, call)
        assert c.duration_sec == 61 and c.disposition == "completed" and c.tenant_id == ACME and c.lead_temperature == "hot"
        assert c.direction == "inbound" and c.breach_tags == []


# ---- repeat, resume, limits -------------------------------------------------------------------------------------------------------


def test_a_second_run_finds_nothing_to_do(world):
    _add(world, ACME, 40)
    assert _run(world).processed == 1
    again = _run(world)
    assert again.processed == 0 and again.status == "done" and again.remaining == 0
    assert len(world.s3.calls) == 1  # S3 was not asked again


def test_batches_and_the_per_run_cap_then_the_next_run_resumes(world):
    ids = [_add(world, ACME, 40 + i) for i in range(5)]
    first = _run(world, batch_size=2, max_records=3)
    assert first.processed == 3 and first.status == "limit_reached" and first.remaining == 2
    assert sum(isinstance(_row(world, i).transcript, str) for i in ids) == 3
    assert [len(k) for k in world.s3.calls] == [2, 1]  # one S3 request per batch, never one per call
    second = _run(world, batch_size=2, max_records=3)
    assert second.processed == 2 and second.status == "done" and second.remaining == 0
    assert all(_row(world, i).transcript == "deleted_under30days_rule" for i in ids)


def test_the_time_budget_stops_the_run_before_the_next_batch(world):
    call = _add(world, ACME, 40)
    result = _run(world, time_budget_s=0)
    assert result.status == "time_limit" and result.processed == 0 and result.remaining == 1
    assert isinstance(_row(world, call).transcript, list)


def test_a_failed_s3_delete_keeps_the_pointer_and_is_retried_next_run(world):
    call = _add(world, ACME, 40, key="stuck.mp3")
    world.s3.fail = {"stuck.mp3"}
    first = _run(world)
    assert first.recording_failures == 1 and first.recordings == 0
    assert _row(world, call).transcript == "deleted_under30days_rule"  # the database part still happened
    assert _row(world, call).recording_url == "stuck.mp3"  # the file may still exist: the pointer must stay
    assert first.remaining == 1
    world.s3.fail = set()
    second = _run(world)
    assert second.recordings == 1 and second.remaining == 0
    assert _row(world, call).recording_url == "deleted_under30days_rule"


def test_a_failed_key_is_not_retried_in_a_loop_inside_the_same_run(world):
    _add(world, ACME, 40, key="stuck.mp3")
    world.s3.fail = {"stuck.mp3"}
    _run(world, batch_size=1)
    assert world.s3.calls == [["stuck.mp3"]]


def test_a_run_killed_after_s3_but_before_the_database_repairs_itself(world):
    call = _add(world, ACME, 40, key="gone.mp3")
    # S3 deleted the file but the database never saw it: the next run asks S3 again, S3 says "deleted" for a missing key, text is written.
    assert _run(world).recordings == 1
    assert _row(world, call).recording_url == "deleted_under30days_rule"


# ---- dry run, policy table, lock -------------------------------------------------------------------------------------------------


def test_dry_run_counts_and_changes_nothing(world):
    call = _add(world, ACME, 40, extracted_data={"a": 1}, lead_reason="warm")
    _add(world, GAMMA, 100, storage="custom", key="own.mp3")
    result = _run(world, dry_run=True)
    assert result.status == "dry_run" and result.processed == 2 and result.transcripts == 2 and result.recordings == 1
    assert result.analysis_fields == 2
    assert _row(world, call).extracted_data == {"a": 1} and _row(world, call).lead_reason == "warm"
    assert result.tenants[str(ACME)].days == 30 and result.tenants[str(GAMMA)].days == 90
    assert world.s3.calls == []
    assert isinstance(_row(world, call).transcript, list)


def test_a_missing_policy_table_deletes_nothing(world):
    call = _add(world, ACME, 400)
    with world.engine.begin() as conn:
        conn.execute(text("DROP TABLE sa_tenant_data_retention"))
    result = _run(world)
    assert result.status == "no_policy_table" and result.processed == 0
    assert world.s3.calls == [] and isinstance(_row(world, call).transcript, list)


def test_a_run_that_finds_the_lock_taken_skips_and_never_waits(world, monkeypatch):
    call = _add(world, ACME, 40)

    class Conn:
        unlocked = False

        def execution_options(self, **kw):
            return self

        def execute(self, stmt, params=None):
            sql = str(stmt)
            if "pg_try_advisory_lock" in sql:
                return SimpleNamespace(scalar=lambda: False)
            if "pg_advisory_unlock" in sql:
                Conn.unlocked = True
            return SimpleNamespace(scalar=lambda: 1)

        def close(self):
            pass

        def invalidate(self):
            pass

    monkeypatch.setattr(call_retention, "engine", SimpleNamespace(dialect=SimpleNamespace(name="postgresql"), connect=lambda: Conn()))
    result = _run(world)
    assert result.status == "locked" and result.processed == 0
    assert isinstance(_row(world, call).transcript, list)
    assert Conn.unlocked is False  # it never held the lock, so it must not release someone else's


def test_the_lock_is_released_after_a_run(world, monkeypatch):
    _add(world, ACME, 40)
    seen = []

    class Conn:
        def execution_options(self, **kw):
            return self

        def execute(self, stmt, params=None):
            sql = str(stmt)
            seen.append("lock" if "pg_try_advisory_lock" in sql else "unlock" if "pg_advisory_unlock" in sql else "ping")
            return SimpleNamespace(scalar=lambda: True)

        def close(self):
            seen.append("closed")

        def invalidate(self):
            pass

    real = world.engine
    fake = SimpleNamespace(dialect=SimpleNamespace(name="postgresql"), connect=lambda: Conn())
    monkeypatch.setattr(call_retention, "engine", fake)
    monkeypatch.setattr(call_retention, "SessionLocal", sessionmaker(bind=real))
    assert _run(world).processed == 1
    assert seen[0] == "lock" and seen[-2:] == ["unlock", "closed"] and "ping" in seen


# ---- switches, audit, settings ------------------------------------------------------------------------------------------------------


def test_the_defaults_are_off_and_dry():
    fields = Settings.model_fields
    assert fields["retention_enabled"].default is False
    assert fields["retention_dry_run"].default is True
    assert fields["retention_interval_minutes"].default == 60
    assert fields["retention_batch_size"].default == 500
    assert fields["retention_max_records_per_run"].default == 5000
    assert fields["retention_soft_time_limit"].default == 120
    assert fields["retention_hard_time_limit"].default == 180


def test_switched_off_does_nothing_at_all(world, monkeypatch):
    call = _add(world, ACME, 400)
    monkeypatch.setattr(settings, "retention_enabled", False)
    monkeypatch.setattr(settings, "retention_dry_run", False)
    assert call_retention.run_scheduled().status == "disabled"
    assert world.s3.calls == [] and isinstance(_row(world, call).transcript, list)


def test_enabled_but_dry_run_only_counts_and_writes_no_audit_row(world, monkeypatch):
    call = _add(world, ACME, 400)
    rows = []
    monkeypatch.setattr(call_retention.audit, "record_separately", lambda action, **f: rows.append((action, f)) or True)
    monkeypatch.setattr(settings, "retention_enabled", True)
    monkeypatch.setattr(settings, "retention_dry_run", True)
    result = call_retention.run_scheduled()
    assert result.status == "dry_run" and result.processed == 1
    assert world.s3.calls == [] and isinstance(_row(world, call).transcript, list) and rows == []


def test_real_run_writes_one_audit_row_per_company_with_counts_only(world, monkeypatch):
    _add(world, ACME, 400)
    _add(world, ACME, 400)
    _add(world, BETA, 400, storage="custom", key="own.mp3")
    rows = []
    monkeypatch.setattr(call_retention.audit, "record_separately", lambda action, **f: rows.append((action, f)) or True)
    monkeypatch.setattr(settings, "retention_enabled", True)
    monkeypatch.setattr(settings, "retention_dry_run", False)
    result = call_retention.run_scheduled()
    assert result.status == "done" and result.transcripts == 3 and result.recordings == 2
    by_tenant = {f["tenant_id"]: f["details"] for _, f in rows}
    assert {a for a, _ in rows} == {"retention.calls_cleaned"} and len(rows) == 2
    assert by_tenant[ACME] == {"retention_days": 30, "calls": 2, "transcripts_cleaned": 2, "analysis_fields_cleaned": 0, "recordings_deleted": 2, "recording_delete_failures": 0}
    assert by_tenant[BETA]["recordings_deleted"] == 0 and by_tenant[BETA]["transcripts_cleaned"] == 1
    for _, fields in rows:
        assert fields["actor_type"] == "system"
        assert "transcript" not in json.dumps(fields["details"]).replace("transcripts_cleaned", "")  # counts only, no content


# ---- the text, the readers ----------------------------------------------------------------------------------------------------------


def test_marker_text_and_helpers():
    assert retention_marker.marker(30) == "deleted_under30days_rule"
    assert retention_marker.marker(1) == "deleted_under1days_rule"
    assert retention_marker.is_marker("deleted_under90days_rule") and not retention_marker.is_marker("hello") and not retention_marker.is_marker(None)
    assert not retention_marker.is_marker([{"role": "user", "content": "deleted_under30days_rule"}])
    assert retention_marker.visible_transcript("deleted_under30days_rule") is None
    assert retention_marker.visible_transcript([1]) == [1] and retention_marker.visible_transcript(None) is None
    assert retention_marker.visible("deleted_under60days_rule") is None and retention_marker.visible({"a": 1}) == {"a": 1}
    assert retention_marker.visible({}) == {} and retention_marker.visible(None) is None
    assert retention_marker.has_recording("a/b.mp3") and not retention_marker.has_recording("deleted_under30days_rule")
    assert not retention_marker.has_recording(None) and not retention_marker.has_recording("")
    assert retention_marker.note_for("deleted_under30days_rule", "x.mp3") == "deleted_under30days_rule"
    assert retention_marker.note_for([], "deleted_under60days_rule") == "deleted_under60days_rule"
    assert retention_marker.note_for([1], "x.mp3") is None


def test_the_call_screen_never_gets_the_text_as_a_transcript_or_a_recording():
    from app.routers.calls import _to_call_out

    call = Call(
        id=uuid.uuid4(), tenant_id=ACME, direction="inbound", started_at=NOW, ended_at=NOW, disposition="completed", breach_tags=[],
        transcript="deleted_under30days_rule", recording_url="deleted_under30days_rule", recording_storage="platform",
        extracted_data="deleted_under30days_rule", evaluation_result="deleted_under30days_rule", session_events="deleted_under30days_rule",
        lead_reason="deleted_under30days_rule", created_at=NOW, updated_at=NOW,
    )
    out = _to_call_out(call, None, None)
    assert out.extracted_data is None and out.evaluation_result is None and out.session_events is None  # JSON fields never carry the text
    assert out.lead_reason == "deleted_under30days_rule"  # plain text, shown as stored
    assert out.transcript is None and out.recording_url is None
    assert out.has_transcript is False and out.has_recording is False
    assert out.retention_note == "deleted_under30days_rule"
    normal = Call(
        id=uuid.uuid4(), tenant_id=ACME, direction="inbound", started_at=NOW, ended_at=NOW, disposition="completed", breach_tags=[],
        transcript=[{"role": "user", "content": "hi"}], recording_url="k.mp3", recording_storage="platform", created_at=NOW, updated_at=NOW,
    )
    out = _to_call_out(normal, None, None)
    assert out.has_transcript and out.has_recording and out.retention_note is None and out.recording_url == f"/api/calls/{normal.id}/recording"


def test_the_public_api_and_webhook_payload_do_not_hand_out_the_text(monkeypatch):
    from app.services import integration_events, public_data

    call = Call(
        id=uuid.uuid4(), tenant_id=ACME, direction="inbound", started_at=NOW, ended_at=NOW, disposition="completed", breach_tags=[],
        transcript="deleted_under30days_rule", recording_url="deleted_under30days_rule", recording_storage="platform",
        extracted_data="deleted_under30days_rule", evaluation_result="deleted_under30days_rule",
    )
    summary = public_data.call_summary(call, None, None)
    assert summary["hasRecording"] is False and summary["hasTranscript"] is False and summary["extractedData"] is None
    data = integration_events.build_call_data(SimpleNamespace(get=lambda *a, **k: None), call, include_transcript=True)
    assert data["transcript"] is None and data["call"]["hasRecording"] is False
    assert data["extractedData"] is None and data["evaluation"] is None


def test_lead_scoring_and_grading_treat_the_text_as_no_conversation():
    from app.services import lead_scoring

    assert lead_scoring.has_conversation("deleted_under30days_rule") is False


# ---- S3 batch delete ----------------------------------------------------------------------------------------------------------------


class FakeClient:
    def __init__(self, errors=None, boom=False):
        self.requests = []
        self.errors = errors or {}
        self.boom = boom

    def delete_objects(self, Bucket, Delete):
        self.requests.append([o["Key"] for o in Delete["Objects"]])
        if self.boom:
            raise RuntimeError("network")
        return {"Errors": [{"Key": k, "Code": c} for k, c in self.errors.items() if k in self.requests[-1]]}


def test_batch_delete_uses_one_request_per_1000_keys_and_reports_each_key():
    client = FakeClient(errors={"k5": "AccessDenied"})
    keys = [f"k{i}" for i in range(1200)]
    done, failed = s3_storage.delete_platform_recordings(keys + ["k1", ""], client=client)
    assert [len(r) for r in client.requests] == [1000, 200]
    assert failed == {"k5": "AccessDenied"} and len(done) == 1199


def test_batch_delete_failure_marks_every_key_failed_and_never_raises():
    done, failed = s3_storage.delete_platform_recordings(["a", "b"], client=FakeClient(boom=True))
    assert done == set() and set(failed) == {"a", "b"}


def test_batch_delete_without_platform_s3_fails_every_key_and_calls_nothing(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: False)
    done, failed = s3_storage.delete_platform_recordings(["a"])
    assert done == set() and failed == {"a": "platform_s3_not_configured"}
    assert s3_storage.delete_platform_recordings([]) == (set(), {})


# ---- Celery wiring, migration ---------------------------------------------------------------------------------------------------


def test_the_task_is_routed_to_its_own_queue_and_scheduled_once_an_interval():
    from sqlalchemy.exc import OperationalError

    from app import tasks
    from app.celery_app import celery_app

    assert celery_app.conf.task_routes == {"retention.cleanup_expired_records": {"queue": "maintenance"}}
    entry = celery_app.conf.beat_schedule["retention-cleanup-expired-records"]
    assert entry["task"] == "retention.cleanup_expired_records"
    assert entry["schedule"] == settings.retention_interval_minutes * 60.0
    assert entry["options"] == {"queue": "maintenance", "expires": settings.retention_interval_minutes * 60.0}
    task = tasks.cleanup_expired_records
    assert task.name == "retention.cleanup_expired_records" and task.max_retries == 3 and task.acks_late is True
    assert task.soft_time_limit == settings.retention_soft_time_limit and task.time_limit == settings.retention_hard_time_limit
    assert OperationalError in task.autoretry_for and task.retry_jitter is True
    # nothing else was rerouted
    assert set(celery_app.conf.task_routes) == {"retention.cleanup_expired_records"}


def test_the_task_calls_the_job_and_survives_the_soft_time_limit(monkeypatch):
    from celery.exceptions import SoftTimeLimitExceeded

    from app import tasks

    calls = []
    monkeypatch.setattr(call_retention, "run_scheduled", lambda: calls.append(1))
    tasks.cleanup_expired_records.run()
    assert calls == [1]

    def boom():
        raise SoftTimeLimitExceeded()

    monkeypatch.setattr(call_retention, "run_scheduled", boom)
    tasks.cleanup_expired_records.run()  # logged, not raised: the finished batches are already saved


def _migration():
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "k5a9c1e3b748_calls_retention_pending_index.py"
    spec = importlib.util.spec_from_file_location("k5a9", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_partial_index_predicate_is_the_text_the_job_queries_with():
    m = _migration()
    assert m.PENDING_SQL == call_retention.PENDING_SQL  # the exact text, or PostgreSQL will not use the partial index
    assert m.down_revision == "k1f7b3c5d924" and m.revision == "k5a9c1e3b748"
