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
