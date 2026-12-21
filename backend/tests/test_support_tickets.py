"""Customer Support: attachment rules, filename safety, event payloads and delivery rules.
Mock-based; a live end-to-end run against the real DB/S3 is done separately."""

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.schemas.integration import IntegrationCreate
from app.schemas.support_ticket import TicketCreate, TicketUpdate
from app.services import integration_events as ie
from app.services import support_tickets as st


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("shot 1.png", "shot 1.png"),
        ("../../etc/passwd.txt", "passwd.txt"),
        ("C:\\Users\\me\\evil.log", "evil.log"),
        ("a/b\\c.PDF", "c.PDF"),
        ("bad<>|name?.csv", "bad___name_.csv"),
        ("  .hidden  ", "hidden"),
        ("", "file"),
        (None, "file"),
        ("...", "file"),
    ],
)
def test_filenames_are_flattened_and_cleaned(raw, expected):
    assert st.safe_filename(raw) == expected


def test_filenames_are_length_capped_but_keep_their_extension():
    name = st.safe_filename("x" * 500 + ".png")
    assert name.endswith(".png") and len(name) <= st.MAX_FILENAME_LEN + 1


@pytest.mark.parametrize("name", ["a.png", "a.JPG", "report.pdf", "out.log", "d.docx", "data.csv", "x.zip"])
def test_common_attachment_types_are_allowed(name):
    assert st.check_attachment_type(name)


@pytest.mark.parametrize("name", ["a.html", "a.svg", "a.js", "a.exe", "a.bat", "a.php", "a", "a.png.exe", "a.htm"])
def test_scriptable_or_executable_types_are_refused(name):
    with pytest.raises(st.AttachmentRejected):
        st.check_attachment_type(name)


def test_limit_matches_the_vobiz_form():
    assert st.MAX_ATTACHMENT_BYTES == 20 * 1024 * 1024


def test_input_schemas_reject_bad_values():
    with pytest.raises(ValueError):
        TicketCreate(subject="x", priority="asap")
    with pytest.raises(ValueError):
        TicketCreate(subject="", priority="low")
    with pytest.raises(ValueError):
        TicketUpdate(status="done")
    assert TicketCreate(subject="ok").priority == "medium" and TicketCreate(subject="ok").category == "general"


def _ticket(**kw):
    base = dict(
        id=uuid.uuid4(), number=1001, subject="S", client="HIT", category="bug", priority="urgent", status="open",
        reported_by="A", assigned_to=None, related_call_id=None, related_agent_id=None,
        created_at=datetime.now(timezone.utc), updated_at=datetime.now(timezone.utc),
    )
    base.update(kw)
    return SimpleNamespace(**base)


def test_event_payload_is_small_and_has_no_description_or_files():
    data = st.ticket_event_data(_ticket(description="SECRET body"), changes={"status": {"from": "open", "to": "resolved"}})
    assert data["ticket"]["number"] == 1001 and data["changes"]["status"]["to"] == "resolved"
    assert "SECRET" not in str(data) and "description" not in data["ticket"] and "attachments" not in str(data)


def test_ticket_events_are_valid_for_integrations_but_not_default():
    assert set(ie.TICKET_EVENT_TYPES) == {"ticket.created", "ticket.updated", "ticket.commented"}
    assert IntegrationCreate(name="n", url="https://x.test", events=["ticket.created"]).events == ["ticket.created"]
    with pytest.raises(ValueError):
        IntegrationCreate(name="n", url="https://x.test", events=["ticket.deleted"])
    default = IntegrationCreate(name="n", url="https://x.test").events
    assert default == list(ie.EVENT_TYPES) and not set(default) & set(ie.TICKET_EVENT_TYPES)  # new integrations stay call-only


TENANT = uuid.uuid4()


def _integration(kind, events, enabled=True):
    return SimpleNamespace(id=uuid.uuid4(), tenant_id=TENANT, kind=kind, events=events, enabled=enabled)


def test_ticket_events_only_go_to_subscribed_webhooks():
    # the query itself already filters enabled + kind == webhook; here we check the event-subscription rule
    added = []
    db = MagicMock()
    db.scalars.return_value.all.return_value = [_integration("webhook", ["ticket.created"]), _integration("webhook", ["call.ended"])]
    db.add.side_effect = added.append
    assert ie.emit_ticket_event(db, "ticket.created", {"ticket": {"id": "x"}}, TENANT) == 1
    assert len(added) == 1 and added[0].tenant_id == TENANT and added[0].event_type == "ticket.created" and added[0].payload["type"] == "ticket.created"


def test_a_broken_emit_never_raises_into_support_handling():
    db = MagicMock()
    db.begin_nested.side_effect = RuntimeError("db down")
    assert ie.emit_ticket_event(db, "ticket.created", {}, TENANT) == 0


# ---- contract with the Super Admin app (docs/support-tickets-contract.md in Voice-AI-Super-Admin) ----------------------------

def test_events_are_written_with_the_tickets_tenant_and_actor_type_tenant():
    tenant = uuid.uuid4()
    db = MagicMock()
    ticket = SimpleNamespace(id=uuid.uuid4(), tenant_id=tenant)
    st.record_event(db, ticket, "Asha", "comment")
    ev = db.add.call_args.args[0]
    assert ev.tenant_id == tenant and ev.actor_type == "tenant" and ev.ticket_id == ticket.id


def test_attachment_key_uses_the_tenant_folder_and_is_recognised_as_s3():
    from app.services import s3_storage, storage
    tenant, ticket, att = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    key = s3_storage.ticket_attachment_object_key(ticket, att, "a.png", tenant)
    assert key.startswith(f"{tenant}_attachments/{ticket}/")
    assert storage.is_s3_ticket_key(key)


def test_older_attachment_keys_and_local_paths_still_resolve_correctly():
    from app.config import settings
    from app.services import s3_storage, storage
    legacy = s3_storage.ticket_attachment_object_key(uuid.uuid4(), uuid.uuid4(), "a.png")
    assert legacy.startswith(f"{settings.s3_ticket_attachments_prefix}/") and storage.is_s3_ticket_key(legacy)
    assert not storage.is_s3_ticket_key("storage/tickets/x/a.png")
    assert not storage.is_s3_ticket_key("not-a-uuid_attachments/x/a.png")


def test_new_columns_exist_on_the_models():
    from app.models.support_ticket import SupportTicket, SupportTicketComment, SupportTicketEvent
    assert {"deleted_at", "last_message_at"} <= set(SupportTicket.__table__.c.keys())
    assert {"sender_type", "author_user_id"} <= set(SupportTicketComment.__table__.c.keys())
    assert "actor_type" in SupportTicketEvent.__table__.c.keys()


# ---- editing the subject and the description (PATCH /api/support/tickets/{id}) ----

def _patch(monkeypatch, ticket, **fields):
    """Runs update_ticket on a plain object with a fake session. Returns (result, events written, webhook extras, commits)."""
    from app.routers import support_tickets as router
    from app.models.support_ticket import SupportTicketEvent

    db = MagicMock()
    emitted = []
    monkeypatch.setattr(router, "_get_ticket", lambda *_: ticket)
    monkeypatch.setattr(router, "_detail", lambda *_: "detail")
    monkeypatch.setattr(router.st, "emit", lambda _db, event, t, **extra: emitted.append((event, extra)))
    result = router.update_ticket(ticket.id, TicketUpdate(**fields), db=db, ctx=MagicMock())
    events = [c.args[0] for c in db.add.call_args_list if isinstance(c.args[0], SupportTicketEvent)]
    return result, events, emitted, db.commit.call_count


def _live_ticket(**kw):
    return _ticket(tenant_id=uuid.uuid4(), description="old text", resolved_at=None, **kw)


def test_update_schema_takes_subject_and_description_with_the_create_limits():
    assert TicketUpdate(subject="New", description="Text").subject == "New"
    assert TicketUpdate(description="").description == ""  # clearing the description is allowed
    with pytest.raises(ValueError):
        TicketUpdate(subject="")
    with pytest.raises(ValueError):
        TicketUpdate(subject="x" * 201)
    with pytest.raises(ValueError):
        TicketUpdate(description="x" * 10001)
    assert TicketUpdate(subject="x" * 200, description="x" * 10000)


def test_a_new_subject_is_saved_and_logged(monkeypatch):
    t = _live_ticket()
    result, events, emitted, commits = _patch(monkeypatch, t, subject="  Calls failing  ", updated_by="Asha")
    assert result == "detail" and t.subject == "Calls failing" and commits == 1
    assert [(e.kind, e.from_value, e.to_value, e.actor, e.actor_type, e.tenant_id) for e in events] == [("subject", "S", "Calls failing", "Asha", "tenant", t.tenant_id)]
    assert emitted[0][0] == "ticket.updated" and emitted[0][1]["changes"]["subject"] == {"from": "S", "to": "Calls failing"}


def test_a_new_description_is_saved_and_the_log_never_holds_the_text(monkeypatch):
    t = _live_ticket()
    _, events, emitted, commits = _patch(monkeypatch, t, description="  a secret detail  ")
    assert t.description == "a secret detail" and commits == 1
    (e,) = events
    assert (e.kind, e.from_value, e.to_value) == ("description", "8 characters", "15 characters")
    assert "secret" not in repr([e.from_value, e.to_value, emitted])  # not in the activity log, not in the webhook


def test_an_unchanged_subject_or_description_writes_nothing(monkeypatch):
    t = _live_ticket()
    _, events, emitted, commits = _patch(monkeypatch, t, subject="S", description="old text")
    assert events == [] and emitted == [] and commits == 0


def test_a_blank_subject_after_trimming_is_refused_and_nothing_changes(monkeypatch):
    from fastapi import HTTPException
    t = _live_ticket()
    with pytest.raises(HTTPException) as err:
        _patch(monkeypatch, t, subject="   ")
    assert err.value.status_code == 422 and t.subject == "S"


def test_subject_description_and_category_can_change_in_one_request(monkeypatch):
    t = _live_ticket()
    _, events, _, commits = _patch(monkeypatch, t, subject="B", description="new", category="billing")
    assert sorted(e.kind for e in events) == ["category", "description", "subject"] and commits == 1
    assert (t.subject, t.description, t.category) == ("B", "new", "billing")


# ---- CHECK constraints on category, priority and status (migration y9f5b1d3e847) ----

def _migration():
    import importlib.util
    from pathlib import Path
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "y9f5b1d3e847_support_tickets_check_values.py"
    spec = importlib.util.spec_from_file_location("y9f5b1d3e847", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_constraint_words_equal_the_words_the_api_accepts():
    from typing import get_args
    from app.schemas.support_ticket import TicketCategory, TicketPriority, TicketStatus
    allowed = _migration().ALLOWED
    assert set(allowed["category"]) == set(get_args(TicketCategory))
    assert set(allowed["priority"]) == set(get_args(TicketPriority))
    assert set(allowed["status"]) == set(get_args(TicketStatus))


def test_the_constraint_conditions_accept_good_words_and_refuse_others():
    import sqlalchemy as sa
    m = _migration()
    engine = sa.create_engine("sqlite://")
    checks = ", ".join(f"CHECK ({m._condition(c)})" for c in m.ALLOWED)
    with engine.begin() as conn:
        conn.execute(sa.text(f"CREATE TABLE support_tickets (category TEXT, priority TEXT, status TEXT, {checks})"))
        for c, p, s in [("bug", "low", "open"), ("feature-request", "urgent", "waiting-on-client"), ("general", "medium", "closed")]:
            conn.execute(sa.text("INSERT INTO support_tickets VALUES (:c, :p, :s)"), {"c": c, "p": p, "s": s})
    for bad in [("Bug", "low", "open"), ("bug", "asap", "open"), ("bug", "low", "done"), ("", "low", "open"), ("bug", "low", "in progress")]:
        with pytest.raises(sa.exc.IntegrityError):
            with engine.begin() as conn:
                conn.execute(sa.text("INSERT INTO support_tickets VALUES (:c, :p, :s)"), dict(zip("cps", bad)))


def test_the_migration_stops_and_changes_nothing_when_a_row_holds_another_word(monkeypatch):
    import sqlalchemy as sa
    m = _migration()
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(sa.text("CREATE TABLE support_tickets (category TEXT, priority TEXT, status TEXT)"))
        conn.execute(sa.text("INSERT INTO support_tickets VALUES ('bug','low','open'), ('Bug','low','open'), ('bug','low','done')"))
        fake_op = MagicMock()
        fake_op.get_bind.return_value = conn
        monkeypatch.setattr(m, "op", fake_op)
        with pytest.raises(RuntimeError) as err:
            m.upgrade()
    assert "category='Bug' (1 rows)" in str(err.value) and "status='done' (1 rows)" in str(err.value)
    fake_op.execute.assert_not_called()  # no constraint was added


def test_the_migration_adds_and_validates_each_constraint_and_downgrade_drops_them(monkeypatch):
    import sqlalchemy as sa
    m = _migration()
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(sa.text("CREATE TABLE support_tickets (category TEXT, priority TEXT, status TEXT)"))
        conn.execute(sa.text("INSERT INTO support_tickets VALUES ('bug','low','open')"))
        fake_op = MagicMock()
        fake_op.get_bind.return_value = conn
        monkeypatch.setattr(m, "op", fake_op)
        m.upgrade()
        m.downgrade()
    sql = [str(c.args[0]) for c in fake_op.execute.call_args_list]
    assert len(sql) == 6
    for column in ("category", "priority", "status"):
        assert any(f"ADD CONSTRAINT ck_support_tickets_{column} CHECK" in s and s.endswith("NOT VALID") for s in sql)
        assert any(f"VALIDATE CONSTRAINT ck_support_tickets_{column}" in s for s in sql)
    assert [c.args[0] for c in fake_op.drop_constraint.call_args_list] == [f"ck_support_tickets_{c}" for c in ("category", "priority", "status")]


def test_there_is_one_alembic_head_and_it_is_the_new_revision():
    import re
    from pathlib import Path
    versions = Path(__file__).resolve().parents[1] / "alembic" / "versions"
    revs, downs = set(), set()
    for f in versions.glob("*.py"):
        body = f.read_text(encoding="utf8")
        revs.add(re.search(r"^revision[^=]*=\s*[\"'](\w+)", body, re.M).group(1))
        downs.update(re.findall(r"[\"'](\w+)[\"']", re.search(r"^down_revision[^=]*=\s*(.+)", body, re.M).group(1)))
    assert downs <= revs, f"a migration points at a revision that has no file: {sorted(downs - revs)}"  # the chain must have no gap
    # y9f5b1d3e847 was the tip when this test was written; later migrations (knowledge_bases recycle bin,
    # leads/follow-up, tools soft delete, consents retention, the application audit log, the storage choice, agent delete keeps history,
    # agent config limits, recycle_bin_settings, a deleted contact keeping its history, phone_numbers.deleted_at) have since
    # extended the chain onto h8c4e0f2d691, then the Super Admin's data retention tables and test_admin role, the calls retention
    # index (k5a9c1e3b748), the Super Admin's telephony provider credentials (n2b6d4f8a913), and now the purchase details on
    # phone_numbers (o3c7e5a9f024), then phone_numbers.provider_id (p4d8f6b2a135), then the Super Admin's per-tenant concurrent calls (q5e9a7c3b246).
    assert revs - downs == {"r6f0b8d4e357"}  # knowledge_bases.kb_revision, on the Super Admin's sa_tenant_concurrent_calls (q5e9a7c3b246)


# ---- tenant-tree attachment layout: <prefix>/<tenant_id>/images|files/HH-0004_image1.jpeg ----------------------------------

@pytest.mark.parametrize(
    "name, category",
    [("a.png", "images"), ("A.JPG", "images"), ("a.jpeg", "images"), ("a.gif", "images"), ("a.webp", "images"),
     ("r.pdf", "files"), ("d.docx", "files"), ("x.xlsx", "files"), ("l.log", "files"), ("z.zip", "files"), ("c.csv", "files"), ("j.json", "files")],
)
def test_every_allowed_type_goes_to_images_or_files(name, category):
    assert st.attachment_category(name) == category
    assert name_is_allowed(name)


def name_is_allowed(name):
    return bool(st.check_attachment_type(name))


@pytest.mark.parametrize("number, code", [(4, "HH-0004"), (1005, "HH-1005"), (12, "HH-0012"), (123456, "HH-123456")])
def test_ticket_code_matches_what_the_ui_shows(number, code):
    assert st.ticket_code(number) == code


def test_tree_file_names_hold_no_user_text_and_lowercase_the_extension():
    assert st.tree_file_name(4, "images", 1, "My Holiday Photo.JPEG") == "HH-0004_image1.jpeg"
    assert st.tree_file_name(4, "files", 2, "../../Quarterly Report.XLSX") == "HH-0004_file2.xlsx"
    assert "Holiday" not in st.tree_file_name(4, "images", 1, "My Holiday Photo.JPEG")


def test_next_sequence_starts_at_one_per_category_and_never_reuses_a_number():
    keys = [
        "voiceai-ticket-attachments/T/images/HH-0004_image1.jpeg",
        "voiceai-ticket-attachments/T/images/HH-0004_image3.png",  # image2 was deleted: 3 stays taken
        "voiceai-ticket-attachments/T/files/HH-0004_file1.pdf",
        "T_attachments/some-ticket/att_old-shape.png",  # other shapes are ignored
        "storage/tickets/x/a.png",
    ]
    assert st.next_tree_sequence(keys, "images") == 4
    assert st.next_tree_sequence(keys, "files") == 2
    assert st.next_tree_sequence([], "images") == 1
    assert st.next_tree_sequence(["a/images/HH-0004_file9.pdf"], "images") == 1  # an image folder only counts image names


def test_tree_key_shape_and_unknown_category():
    from app.config import settings
    from app.services import s3_storage, storage
    tenant = uuid.uuid4()
    key = s3_storage.ticket_attachment_tree_key(tenant, "images", "HH-0004_image1.jpeg")
    assert key == f"{settings.s3_ticket_attachments_prefix}/{tenant}/images/HH-0004_image1.jpeg"
    assert storage.is_s3_ticket_key(key)
    with pytest.raises(ValueError):
        s3_storage.ticket_attachment_tree_key(tenant, "other", "x.png")


def test_layout_defaults_to_legacy_so_deploying_changes_nothing():
    from app.config import Settings
    assert Settings.model_fields["ticket_attachment_layout"].default == "legacy"


class _FakeS3:
    """Just enough of a boto3 client: head_object/put_object/paginator, in memory."""
    def __init__(self, keys=()):
        self.keys = set(keys)
        self.puts = []

    def head_object(self, Bucket, Key):
        from botocore.exceptions import ClientError
        if Key not in self.keys:
            raise ClientError({"Error": {"Code": "404", "Message": "Not Found"}}, "HeadObject")
        return {}

    def put_object(self, Bucket, Key, Body=b""):
        self.keys.add(Key)
        self.puts.append(Key)

    def get_paginator(self, name):
        assert name == "list_objects_v2"
        outer = self

        class _P:
            def paginate(self, Bucket, Prefix, Delimiter):
                prefixes = {Prefix + k[len(Prefix):].split("/", 1)[0] + "/" for k in outer.keys if k.startswith(Prefix) and "/" in k[len(Prefix):]}
                yield {"CommonPrefixes": [{"Prefix": p} for p in sorted(prefixes)]}
        return _P()


@pytest.fixture
def s3_configured(monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "s3_bucket", "bucket")
    monkeypatch.setattr(settings, "s3_region", "ap-south-1")
    monkeypatch.setattr(settings, "s3_access_key_id", "k")
    monkeypatch.setattr(settings, "s3_secret_access_key", "s")


def test_ensure_ticket_folders_creates_both_markers_and_is_idempotent(s3_configured):
    from app.services import s3_storage
    tenant, fake = uuid.uuid4(), _FakeS3()
    assert s3_storage.ensure_ticket_folders(tenant, fake) == 2
    assert sorted(fake.keys) == sorted(s3_storage.tenant_folder_markers(tenant))
    assert all(k.endswith(("/images/", "/files/")) for k in fake.keys)
    assert s3_storage.ensure_ticket_folders(tenant, fake) == 0 and len(fake.puts) == 2  # second call writes nothing


def test_ensure_ticket_folders_fills_in_only_the_missing_marker(s3_configured):
    from app.services import s3_storage
    tenant = uuid.uuid4()
    images, files = s3_storage.tenant_folder_markers(tenant)
    fake = _FakeS3([images])
    assert s3_storage.ensure_ticket_folders(tenant, fake) == 1 and fake.puts == [files]


def test_ensure_ticket_folders_does_nothing_without_s3_and_raises_on_a_real_error(monkeypatch):
    from app.config import settings
    from app.services import s3_storage
    monkeypatch.setattr(settings, "s3_bucket", None)
    assert s3_storage.ensure_ticket_folders(uuid.uuid4(), _FakeS3()) == 0


def test_a_real_s3_error_is_not_swallowed_by_ensure(s3_configured):
    from botocore.exceptions import ClientError
    from app.services import s3_storage

    class Denied(_FakeS3):
        def head_object(self, Bucket, Key):
            raise ClientError({"Error": {"Code": "403", "Message": "Forbidden"}}, "HeadObject")

    with pytest.raises(ClientError):
        s3_storage.ensure_ticket_folders(uuid.uuid4(), Denied())


def test_signup_wrapper_never_raises(monkeypatch):
    from app.services import s3_storage, tenant_folders
    monkeypatch.setattr(s3_storage, "ensure_ticket_folders", MagicMock(side_effect=RuntimeError("s3 down")))
    assert tenant_folders.ensure_for_tenant(uuid.uuid4()) == 0


def test_reconciler_creates_folders_only_for_tenants_that_have_none(s3_configured):
    from app.services import s3_storage, tenant_folders
    have, new1, new2 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    fake = _FakeS3(s3_storage.tenant_folder_markers(have))
    db = MagicMock()
    db.scalars.return_value.all.return_value = [have, new1, new2]
    result = tenant_folders.reconcile(db, fake)
    assert result["markers_created"] == 4 and result["already_present"] == 1 and result["failed"] == 0
    for t in (have, new1, new2):
        assert set(s3_storage.tenant_folder_markers(t)) <= fake.keys
    assert tenant_folders.reconcile(db, fake)["markers_created"] == 0  # nothing left to do


def test_reconciler_keeps_going_when_one_tenant_fails(s3_configured, monkeypatch):
    from app.services import s3_storage, tenant_folders
    bad, good = uuid.uuid4(), uuid.uuid4()
    real = s3_storage.ensure_ticket_folders

    def flaky(tenant_id, client=None):
        if tenant_id == bad:
            raise RuntimeError("boom")
        return real(tenant_id, client)

    monkeypatch.setattr(s3_storage, "ensure_ticket_folders", flaky)
    db = MagicMock()
    db.scalars.return_value.all.return_value = [bad, good]
    result = tenant_folders.reconcile(db, _FakeS3())
    assert result["failed"] == 1 and result["markers_created"] == 2


def test_reconciler_skips_when_s3_is_not_configured(monkeypatch):
    from app.config import settings
    from app.services import tenant_folders
    monkeypatch.setattr(settings, "s3_bucket", None)
    assert tenant_folders.reconcile(MagicMock()) == {"skipped": "s3_not_configured"}


def test_the_reconciler_is_scheduled_every_five_minutes():
    from app.celery_app import celery_app
    entry = celery_app.conf.beat_schedule["ensure-tenant-attachment-folders"]
    assert entry["task"] == "app.tasks.ensure_tenant_attachment_folders" and entry["schedule"] == 300.0


def test_save_writes_the_tree_key_to_s3_and_still_works_for_the_legacy_shape(s3_configured, monkeypatch):
    from app.services import s3_storage, storage
    tenant, ticket, att = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    uploaded = {}
    monkeypatch.setattr(s3_storage, "upload_ticket_attachment", lambda key, data: uploaded.update({key: data}))
    monkeypatch.setattr(s3_storage, "ensure_ticket_folders", lambda t: 0)
    key = storage.save_ticket_attachment(ticket, att, "Shot.PNG", b"x", tenant_id=tenant, tree=("images", "HH-0004_image1.png"))
    assert key.endswith(f"/{tenant}/images/HH-0004_image1.png") and uploaded == {key: b"x"}
    legacy = storage.save_ticket_attachment(ticket, att, "a.png", b"y", tenant_id=tenant)
    assert legacy.startswith(f"{tenant}_attachments/{ticket}/")


def test_a_failing_folder_marker_never_fails_the_upload(s3_configured, monkeypatch):
    from app.services import s3_storage, storage
    monkeypatch.setattr(s3_storage, "upload_ticket_attachment", lambda key, data: None)
    monkeypatch.setattr(s3_storage, "ensure_ticket_folders", MagicMock(side_effect=RuntimeError("no list permission")))
    key = storage.save_ticket_attachment(uuid.uuid4(), uuid.uuid4(), "a.pdf", b"x", tenant_id=uuid.uuid4(), tree=("files", "HH-0001_file1.pdf"))
    assert key.endswith("/files/HH-0001_file1.pdf")


def test_the_tree_layout_needs_a_tenant():
    from app.services import storage
    with pytest.raises(ValueError):
        storage.save_ticket_attachment(uuid.uuid4(), uuid.uuid4(), "a.png", b"x", tenant_id=None, tree=("images", "HH-0001_image1.png"))


def test_local_fallback_mirrors_the_tree_layout(monkeypatch, tmp_path):
    from app.config import settings
    from app.services import storage
    monkeypatch.setattr(settings, "s3_bucket", None)
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    tenant = uuid.uuid4()
    path = storage.save_ticket_attachment(uuid.uuid4(), uuid.uuid4(), "a.pdf", b"hello", tenant_id=tenant, tree=("files", "HH-0007_file1.pdf"))
    assert path == str(tmp_path / "tickets" / str(tenant) / "files" / "HH-0007_file1.pdf")
    assert (tmp_path / "tickets" / str(tenant) / "files" / "HH-0007_file1.pdf").read_bytes() == b"hello"


# ---- the upload route in tenant_tree mode (db and storage mocked: no database needed) ----------------------------------------

class _Upload:
    def __init__(self, filename, data):
        self.filename, self._data, self._read = filename, data, False

    async def read(self, n=-1):
        if self._read:
            return b""
        self._read = True
        return self._data


async def _run_upload(monkeypatch, files, existing_keys, layout="tenant_tree", number=4):
    from app.config import settings
    from app.routers import support_tickets as route
    monkeypatch.setattr(settings, "ticket_attachment_layout", layout)
    tenant = uuid.uuid4()
    ticket = SimpleNamespace(id=uuid.uuid4(), tenant_id=tenant, number=number, updated_at=None)
    monkeypatch.setattr(route, "_get_ticket", lambda db, tid, ctx: ticket)
    monkeypatch.setattr(route, "_detail", lambda db, t: "detail")
    monkeypatch.setattr(route.st, "record_event", lambda *a, **k: None)
    saved = []

    def fake_save(ticket_id, att_id, name, data, tenant_id=None, tree=None):
        key = f"saved/{tree[0]}/{tree[1]}" if tree else f"legacy/{name}"
        saved.append((key, tree))
        return key

    monkeypatch.setattr(route.storage, "save_ticket_attachment", fake_save)
    db = MagicMock()
    db.scalar.return_value = 0
    db.scalars.return_value.all.return_value = existing_keys
    added = []
    db.add.side_effect = added.append
    await route.upload_attachments(ticket.id, files=[_Upload(n, b"data") for n in files], comment_id=None, uploaded_by="Asha", db=db, ctx=MagicMock())
    return saved, added, db


async def test_upload_in_tree_mode_names_images_and_files_per_ticket(monkeypatch):
    saved, added, db = await _run_upload(monkeypatch, ["Shot.PNG", "Report.PDF", "b.jpg", "Sheet.XLSX"], existing_keys=[])
    assert [k for k, _ in saved] == [
        "saved/images/HH-0004_image1.png", "saved/files/HH-0004_file1.pdf", "saved/images/HH-0004_image2.jpg", "saved/files/HH-0004_file2.xlsx",
    ]
    # the original name is kept in the row, not in the key
    assert [a.filename for a in added if hasattr(a, "storage_key")] == ["Shot.PNG", "Report.PDF", "b.jpg", "Sheet.XLSX"]
    assert [a.storage_key for a in added if hasattr(a, "storage_key")][0] == "saved/images/HH-0004_image1.png"


async def test_upload_in_tree_mode_continues_after_the_highest_existing_number(monkeypatch):
    existing = ["p/T/images/HH-0004_image1.jpeg", "p/T/images/HH-0004_image2.png", "p/T/files/HH-0004_file1.pdf"]
    saved, _, _ = await _run_upload(monkeypatch, ["c.png", "d.docx"], existing_keys=existing)
    assert [k for k, _ in saved] == ["saved/images/HH-0004_image3.png", "saved/files/HH-0004_file2.docx"]


async def test_upload_in_tree_mode_locks_the_ticket_row_before_numbering(monkeypatch):
    _, _, db = await _run_upload(monkeypatch, ["a.png"], existing_keys=[])
    locked = [c for c in db.execute.call_args_list if "FOR UPDATE" in str(c.args[0]).upper()]
    assert len(locked) == 1


async def test_upload_in_legacy_mode_is_unchanged_and_takes_no_lock(monkeypatch):
    saved, _, db = await _run_upload(monkeypatch, ["a.png", "b.pdf"], existing_keys=[], layout="legacy")
    assert [k for k, tree in saved] == ["legacy/a.png", "legacy/b.pdf"] and all(tree is None for _, tree in saved)
    assert db.execute.call_count == 0


async def test_a_failed_save_deletes_what_was_already_written_and_commits_nothing(monkeypatch):
    from app.routers import support_tickets as route
    from fastapi import HTTPException
    from app.config import settings
    monkeypatch.setattr(settings, "ticket_attachment_layout", "tenant_tree")
    ticket = SimpleNamespace(id=uuid.uuid4(), tenant_id=uuid.uuid4(), number=9, updated_at=None)
    monkeypatch.setattr(route, "_get_ticket", lambda db, tid, ctx: ticket)
    calls = {"n": 0, "deleted": []}

    def flaky_save(ticket_id, att_id, name, data, tenant_id=None, tree=None):
        calls["n"] += 1
        if calls["n"] == 2:
            raise RuntimeError("s3 down")
        return f"k/{tree[1]}"

    monkeypatch.setattr(route.storage, "save_ticket_attachment", flaky_save)
    monkeypatch.setattr(route.storage, "delete_ticket_attachment", lambda key: calls["deleted"].append(key))
    db = MagicMock()
    db.scalar.return_value = 0
    db.scalars.return_value.all.return_value = []
    with pytest.raises(HTTPException) as e:
        await route.upload_attachments(ticket.id, files=[_Upload("a.png", b"x"), _Upload("b.png", b"y")], comment_id=None, uploaded_by="A", db=db, ctx=MagicMock())
    assert e.value.status_code == 500 and calls["deleted"] == ["k/HH-0009_image1.png"]
    db.rollback.assert_called_once()
    db.commit.assert_not_called()
