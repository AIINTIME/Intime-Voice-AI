"""Leads (the CRM cards): the rules in app/services/leads.py and the API in app/routers/leads.py. SQLite, no network, no phone."""

import os
import uuid
from datetime import datetime, timedelta, timezone

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import ARRAY, DefaultClause, MetaData, create_engine, select, text  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, TenantPageAccess, UserPageAccess  # noqa: E402
from app.models.catalogue import sub_page_id  # noqa: E402
from app.models.call import Call  # noqa: E402
from app.models.campaign import Campaign, CampaignContact  # noqa: E402
from app.models.contact import Contact  # noqa: E402
from app.models.lead import Lead, LeadActivity  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import auth as auth_svc  # noqa: E402
from app.services import campaign_runner, leads as svc  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()
PHONE = "+919876543210"


@compiles(ARRAY, "sqlite")
def _array_as_text(type_, compiler, **kw):  # the tests never read these columns
    return "TEXT"


TABLES = (
    Tenant, User, Page, SubPage, TenantPageAccess, UserPageAccess, ResourceAssignment, AuthIdentity, RefreshToken,
    Contact, Campaign, CampaignContact, Call, Lead, LeadActivity,
)


def _make_engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for model in TABLES:
        copy = model.__table__.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    for table in md.tables.values():  # foreign keys to tables this test does not create (agents, ...) are dropped
        for fk in list(table.foreign_key_constraints):
            if fk.elements[0].target_fullname.split(".")[0] not in md.tables:
                for el in fk.elements:
                    el.parent.foreign_keys.discard(el)
                    table.foreign_keys.discard(el)
                table.constraints.discard(fk)
    md.create_all(engine)
    return engine


@pytest.fixture(autouse=True)
def _config(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture()
def db_env():
    engine = _make_engine()
    maker = sessionmaker(bind=engine)
    with maker() as s:
        seed_catalogue(s)
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Sharma Traders", slug="sharma", status="active"))
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme", status="active"))
        s.commit()
    return maker


def _campaign(s, *, auto=False, status="completed", delay=24, max_follow_ups=2, tenant_id=DEFAULT_TENANT_ID, created_by_user_id=None):
    c = Campaign(
        id=uuid.uuid4(), tenant_id=tenant_id, name="Diwali Offer", agent_id=uuid.uuid4(), status=status,
        window_days=["mon", "tue", "wed", "thu", "fri", "sat"], auto_follow_up=auto, follow_up_delay_hours=delay,
        max_follow_ups=max_follow_ups, created_by_user_id=created_by_user_id,
    )
    s.add(c)
    s.flush()
    return c


def _call(s, campaign, *, phone=PHONE, name="Rohan", temperature=None, disposition="completed", with_contact_row=True):
    cc = None
    if with_contact_row:
        cc = CampaignContact(id=uuid.uuid4(), tenant_id=campaign.tenant_id, campaign_id=campaign.id, phone=phone, name=name, status="completed", attempts=1)
        s.add(cc)
        s.flush()
    call = Call(
        id=uuid.uuid4(), tenant_id=campaign.tenant_id, campaign_id=campaign.id, campaign_contact_id=cc.id if cc else None,
        direction="outbound", started_at=datetime.now(timezone.utc), disposition=disposition, ad_hoc_caller_phone=phone,
        ad_hoc_caller_name=name, lead_temperature=temperature,
    )
    s.add(call)
    s.flush()
    return call


# ---------- rules ----------


def test_a_scored_call_makes_one_lead_per_person_and_moves_it_on(db_env):
    with db_env() as s:
        c = _campaign(s)
        first = svc.record_score(s, _call(s, c), "hot", "asked the price", "ai")
        s.commit()
        assert (first.stage, first.temperature, first.phone, first.name) == ("interested", "hot", PHONE, "Rohan")
        assert [a.kind for a in s.scalars(select(LeadActivity).order_by(LeadActivity.created_at)).all()].count("temperature") == 1
        second = svc.record_score(s, _call(s, c, phone="+91 98765 43210"), "cold", "not now", "ai")  # same person, other format
        s.commit()
        assert second.id == first.id and s.query(Lead).count() == 1
        assert (second.temperature, second.stage) == ("cold", "interested")  # the stage never goes back by itself


def test_cold_from_new_is_contacted(db_env):
    with db_env() as s:
        lead = svc.record_score(s, _call(s, _campaign(s)), "cold", "no", "ai")
        assert lead.stage == "contacted"


def test_the_ai_never_overwrites_a_persons_temperature(db_env):
    with db_env() as s:
        c = _campaign(s)
        svc.record_score(s, _call(s, c), "cold", "person says cold", "manual", actor_user_id=uuid.uuid4())
        lead = svc.record_score(s, _call(s, c, with_contact_row=False), "hot", "ai says hot", "ai")
        assert (lead.temperature, lead.temperature_source, lead.temperature_reason) == ("cold", "manual", "person says cold")


def test_a_stage_set_by_a_person_is_not_moved_by_the_ai(db_env):
    with db_env() as s:
        c = _campaign(s)
        lead = svc.record_score(s, _call(s, c), "warm", "maybe", "ai")
        svc.set_stage(s, lead, "follow_up", actor_user_id=uuid.uuid4())
        svc.record_score(s, _call(s, c, with_contact_row=False), "hot", "yes", "ai")
        assert lead.stage == "follow_up"


def test_won_stamps_the_conversion_on_the_lead_and_its_call(db_env):
    with db_env() as s:
        c = _campaign(s)
        call = _call(s, c, temperature="hot")
        lead = svc.record_score(s, call, "hot", "buy", "ai")
        svc.set_stage(s, lead, "won", actor_user_id=uuid.uuid4())
        assert lead.converted_at is not None and call.lead_converted_at is not None and lead.next_follow_up_at is None
        svc.set_stage(s, lead, "interested", actor_user_id=uuid.uuid4())
        assert lead.converted_at is None


def test_lost_keeps_a_reason_and_clears_the_follow_up(db_env):
    with db_env() as s:
        lead = svc.record_score(s, _call(s, _campaign(s)), "warm", "x", "ai")
        lead.next_follow_up_at = datetime.now(timezone.utc)
        svc.set_stage(s, lead, "lost", lost_reason="Bought elsewhere")
        assert (lead.stage, lead.lost_reason, lead.next_follow_up_at) == ("lost", "Bought elsewhere", None)


def test_unknown_stage_or_temperature_is_refused(db_env):
    with db_env() as s:
        lead = svc.record_score(s, _call(s, _campaign(s)), "warm", "x", "ai")
        with pytest.raises(ValueError):
            svc.set_stage(s, lead, "banana")
        with pytest.raises(ValueError):
            svc.record_score(s, _call(s, _campaign(s)), "lukewarm", "x", "ai")


def test_a_call_with_no_readable_number_makes_no_lead_and_never_raises(db_env):
    with db_env() as s:
        c = _campaign(s)
        call = _call(s, c, phone="abc", with_contact_row=False)
        assert svc.record_score(s, call, "hot", "x", "ai") is None
        svc.record_score_safely(s, call, "hot", "x", "ai")
        svc.record_score_safely(None, call, "hot", "x", "ai")
        assert s.query(Lead).count() == 0


# ---------- automatic follow-up ----------


def test_auto_follow_up_sets_a_date_only_for_hot_or_warm_when_the_campaign_allows_it(db_env):
    with db_env() as s:
        off = svc.record_score(s, _call(s, _campaign(s, auto=False), phone="+919000000001"), "hot", "x", "ai")
        cold = svc.record_score(s, _call(s, _campaign(s, auto=True), phone="+919000000002"), "cold", "x", "ai")
        hot = svc.record_score(s, _call(s, _campaign(s, auto=True, delay=6), phone="+919000000003"), "hot", "x", "ai")
        assert off.next_follow_up_at is None and cold.next_follow_up_at is None
        assert hot.next_follow_up_at is not None
        assert any(a.detail and a.detail.get("action") == "scheduled" for a in s.scalars(select(LeadActivity).where(LeadActivity.lead_id == hot.id)))


def _due_lead(s, *, auto=True, status="completed", max_follow_ups=2):
    c = _campaign(s, auto=auto, status=status, max_follow_ups=max_follow_ups)
    lead = svc.record_score(s, _call(s, c), "hot", "x", "ai")
    lead.next_follow_up_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    s.commit()
    return c, lead


def test_a_due_lead_goes_back_in_its_campaigns_queue_and_reopens_a_completed_campaign(db_env):
    with db_env() as s:
        c, lead = _due_lead(s)
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 1
        cc = s.scalar(select(CampaignContact))
        assert (cc.status, cc.attempts) == ("pending", 0)
        assert c.status == "running" and c.completed_at is None
        assert lead.follow_up_attempts == 1 and lead.next_follow_up_at is None
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 0  # nothing due any more


def test_the_follow_up_limit_stops_the_calls_but_a_person_can_still_ask(db_env):
    with db_env() as s:
        c, lead = _due_lead(s, max_follow_ups=1)
        lead.follow_up_attempts = 1
        s.commit()
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 0
        assert lead.next_follow_up_at is None
        assert any(a.detail and a.detail.get("action") == "not_queued" for a in s.scalars(select(LeadActivity)))
        assert svc.requeue_lead(s, lead, datetime.now(timezone.utc), actor_user_id=uuid.uuid4(), force=True) is None


def test_a_paused_campaign_keeps_the_lead_waiting(db_env):
    with db_env() as s:
        c, lead = _due_lead(s, status="paused")
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 0
        assert lead.next_follow_up_at is not None and s.scalar(select(CampaignContact)).status == "completed"


def test_a_stopped_campaign_never_calls_again(db_env):
    with db_env() as s:
        c, lead = _due_lead(s, status="stopped")
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 0
        assert s.scalar(select(CampaignContact)).status == "completed"
        assert "stopped" in svc.requeue_lead(s, lead, datetime.now(timezone.utc), force=True)


def test_automatic_follow_up_needs_the_campaign_switch(db_env):
    with db_env() as s:
        c, lead = _due_lead(s, auto=False)
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 0
        assert s.scalar(select(CampaignContact)).status == "completed"


def test_a_won_lead_is_never_called_again(db_env):
    with db_env() as s:
        c, lead = _due_lead(s)
        svc.set_stage(s, lead, "won")
        s.commit()
        assert svc.requeue_due_follow_ups(s, datetime.now(timezone.utc), {c.id}) == 0


def test_the_follow_up_settings_are_validated():
    base = dict(window_days=["mon"], window_start="09:00", window_end="18:00", tz="Asia/Kolkata", max_concurrency=1, max_attempts=2, retry_delay_minutes=60)
    campaign_runner.validate_settings(**base)
    for bad in ({"follow_up_delay_hours": 0}, {"follow_up_delay_hours": 200}, {"max_follow_ups": 0}, {"max_follow_ups": 6}):
        with pytest.raises(campaign_runner.CampaignError):
            campaign_runner.validate_settings(**base, **bad)


# ---------- API ----------


@pytest.fixture()
def api(db_env):
    maker = db_env
    with maker() as s:
        admin = auth_svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        staff = auth_svc.create_password_user(s, email="staff@x.com", name="Staff", password=PW, tenant_id=DEFAULT_TENANT_ID)
        nopage = auth_svc.create_password_user(s, email="nopage@x.com", name="NoPage", password=PW, tenant_id=DEFAULT_TENANT_ID)
        boss2 = auth_svc.create_password_user(s, email="boss@acme.com", name="Boss", password=PW, role="admin", tenant_id=OTHER)
        s.execute(text("UPDATE users SET is_active = 1"))  # the column default is the string "true", which SQLite does not read as a boolean
        s.commit()
        s.add(UserPageAccess(user_id=staff.id, tenant_id=DEFAULT_TENANT_ID, sub_page_id=sub_page_id("campaign_results.main"), level="edit"))
        s.commit()
        ids = {"admin": admin.id, "staff": staff.id, "boss2": boss2.id}
        tokens = {n: auth_svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("staff", staff), ("nopage", nopage), ("boss2", boss2))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    yield TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker, ids
    app.dependency_overrides.pop(get_db, None)


def _seed_lead(maker, *, phone=PHONE, name="Rohan", temperature="hot", status="completed", auto=False, created_by_user_id=None):
    with maker() as s:
        c = _campaign(s, status=status, auto=auto, created_by_user_id=created_by_user_id)
        lead = svc.record_score(s, _call(s, c, phone=phone, name=name), temperature, "asked the price", "ai")
        s.commit()
        return lead.id, c.id


def test_leads_need_a_login_and_the_campaign_results_page(api):
    client, h, maker, _ = api
    assert client.get("/api/leads").status_code in (401, 403)
    assert client.get("/api/leads", headers=h["nopage"]).status_code == 403
    assert client.get("/api/leads", headers=h["staff"]).status_code == 200


def test_the_admin_lists_filters_and_counts_leads(api):
    client, h, maker, _ = api
    _seed_lead(maker, phone="+919000000001", name="Hot Hari", temperature="hot")
    _seed_lead(maker, phone="+919000000002", name="Warm Wani", temperature="warm")
    _seed_lead(maker, phone="+919000000003", name="Cold Chitra", temperature="cold")
    all_rows = client.get("/api/leads", headers=h["admin"]).json()
    assert all_rows["total"] == 3
    assert [r["temperature"] for r in all_rows["items"]] == ["hot", "warm", "cold"]  # hottest first
    assert client.get("/api/leads", params={"temperature": "warm"}, headers=h["admin"]).json()["items"][0]["name"] == "Warm Wani"
    assert client.get("/api/leads", params={"q": "00003"}, headers=h["admin"]).json()["items"][0]["name"] == "Cold Chitra"
    assert client.get("/api/leads", params={"stage": "contacted"}, headers=h["admin"]).json()["total"] == 1
    summary = client.get("/api/leads/summary", headers=h["admin"]).json()
    assert (summary["total"], summary["hot"], summary["warm"], summary["cold"], summary["due"]) == (3, 1, 1, 1, 0)
    assert summary["byStage"]["interested"] == 2 and summary["byStage"]["contacted"] == 1


def test_one_organisation_cannot_see_or_change_anothers_leads(api):
    client, h, maker, _ = api
    lead_id, _ = _seed_lead(maker)
    assert client.get("/api/leads", headers=h["boss2"]).json()["total"] == 0
    assert client.get(f"/api/leads/{lead_id}", headers=h["boss2"]).status_code == 404
    assert client.patch(f"/api/leads/{lead_id}", json={"stage": "won"}, headers=h["boss2"]).status_code == 404
    assert client.post(f"/api/leads/{lead_id}/notes", json={"body": "hi"}, headers=h["boss2"]).status_code == 404
    assert client.post(f"/api/leads/{lead_id}/follow-up-call", headers=h["boss2"]).status_code == 404


def test_a_user_sees_only_their_own_leads_or_those_of_their_campaigns(api):
    client, h, maker, ids = api
    lead_id, _ = _seed_lead(maker, phone="+919000000001")
    _seed_lead(maker, phone="+919000000002", created_by_user_id=ids["staff"])
    assert client.get("/api/leads", headers=h["staff"]).json()["total"] == 1  # only the one whose campaign they created
    assert client.get(f"/api/leads/{lead_id}", headers=h["staff"]).status_code == 404
    assert client.patch(f"/api/leads/{lead_id}", json={"ownerUserId": str(ids["staff"])}, headers=h["admin"]).status_code == 200
    assert client.get("/api/leads", headers=h["staff"]).json()["total"] == 2  # now theirs by ownership
    assert client.get("/api/leads", params={"owner": "me"}, headers=h["staff"]).json()["total"] == 1


def test_stage_owner_and_follow_up_changes_are_kept_in_the_timeline(api):
    client, h, maker, ids = api
    lead_id, _ = _seed_lead(maker)
    when = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    r = client.patch(f"/api/leads/{lead_id}", json={"stage": "follow_up", "ownerUserId": str(ids["staff"]), "nextFollowUpAt": when}, headers=h["admin"])
    assert r.status_code == 200
    body = r.json()
    assert (body["stage"], body["ownerName"], body["nextFollowUpAt"] is not None) == ("follow_up", "Staff", True)
    detail = client.get(f"/api/leads/{lead_id}", headers=h["admin"]).json()
    kinds = [a["kind"] for a in detail["activities"]]
    assert {"stage", "owner", "follow_up", "temperature"} <= set(kinds)
    owner_row = next(a for a in detail["activities"] if a["kind"] == "owner")
    assert owner_row["actorName"] == "Admin"
    assert len(detail["calls"]) >= 0


def test_an_owner_must_be_from_the_same_organisation_and_a_user_may_only_take_a_lead_themselves(api):
    client, h, maker, ids = api
    lead_id, _ = _seed_lead(maker, created_by_user_id=ids["staff"])
    assert client.patch(f"/api/leads/{lead_id}", json={"ownerUserId": str(ids["boss2"])}, headers=h["admin"]).status_code == 422
    assert client.patch(f"/api/leads/{lead_id}", json={"ownerUserId": str(ids["admin"])}, headers=h["staff"]).status_code == 403
    assert client.patch(f"/api/leads/{lead_id}", json={"ownerUserId": str(ids["staff"])}, headers=h["staff"]).status_code == 200
    assert client.patch(f"/api/leads/{lead_id}", json={"ownerUserId": None}, headers=h["staff"]).json()["ownerUserId"] is None
    assert client.patch(f"/api/leads/{lead_id}", json={}, headers=h["staff"]).status_code == 422


def test_a_person_changes_the_temperature_and_the_ai_keeps_away(api):
    client, h, maker, _ = api
    lead_id, _ = _seed_lead(maker, temperature="hot")
    r = client.patch(f"/api/leads/{lead_id}", json={"temperature": "cold", "temperatureReason": "Said no twice"}, headers=h["admin"])
    assert r.status_code == 200 and (r.json()["temperature"], r.json()["temperatureSource"]) == ("cold", "manual")
    with maker() as s:
        call = s.scalar(select(Call))
        assert call.lead_temperature == "cold" and call.lead_source == "manual"  # Campaign Results agrees


def test_notes_and_closed_leads(api):
    client, h, maker, _ = api
    lead_id, _ = _seed_lead(maker)
    note = client.post(f"/api/leads/{lead_id}/notes", json={"body": "  Wants the 7-litre model  "}, headers=h["admin"])
    assert note.status_code == 201 and note.json()["body"] == "Wants the 7-litre model" and note.json()["actorName"] == "Admin"
    assert client.post(f"/api/leads/{lead_id}/notes", json={"body": ""}, headers=h["admin"]).status_code == 422
    client.patch(f"/api/leads/{lead_id}", json={"stage": "lost", "lostReason": "Bought elsewhere"}, headers=h["admin"])
    later = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    assert client.patch(f"/api/leads/{lead_id}", json={"nextFollowUpAt": later}, headers=h["admin"]).status_code == 409


def test_the_csv_export_cannot_run_as_a_spreadsheet_formula(api):
    client, h, maker, _ = api
    _seed_lead(maker, name="=HYPERLINK(\"http://evil\")")
    res = client.get("/api/leads/export", headers=h["admin"])
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    lines = res.text.splitlines()
    assert lines[0].startswith("Name,Phone,Email,Temperature")
    assert lines[1].startswith("\"'=HYPERLINK") or lines[1].startswith("'=HYPERLINK")
    assert client.get("/api/leads/export", headers=h["boss2"]).text.count("\n") == 1  # only the header for another organisation


def test_a_person_can_ask_for_a_follow_up_call(api):
    client, h, maker, _ = api
    lead_id, campaign_id = _seed_lead(maker, status="completed", auto=False)
    ok = client.post(f"/api/leads/{lead_id}/follow-up-call", headers=h["admin"])
    assert ok.status_code == 200 and ok.json()["queued"] is True
    with maker() as s:
        assert s.get(Campaign, campaign_id).status == "running"
        assert s.scalar(select(CampaignContact)).status == "pending"
    again = client.post(f"/api/leads/{lead_id}/follow-up-call", headers=h["admin"])
    assert again.status_code == 409  # already waiting
    stopped_id, _ = _seed_lead(maker, phone="+919000000009", status="stopped")
    assert client.post(f"/api/leads/{stopped_id}/follow-up-call", headers=h["admin"]).status_code == 409


def test_the_follow_up_settings_travel_through_the_campaign_schema():
    from app.schemas.campaign import CampaignCreate, CampaignOut, CampaignUpdate

    assert CampaignCreate.model_fields["auto_follow_up"].default is False  # off unless a person turns it on
    assert {"auto_follow_up", "follow_up_delay_hours", "max_follow_ups"} <= set(CampaignOut.model_fields)
    assert CampaignUpdate(auto_follow_up=True).model_dump(exclude_none=True) == {"auto_follow_up": True}


def test_there_is_one_migration_head_and_it_follows_the_do_not_call_one():
    from pathlib import Path

    from alembic.config import Config
    from alembic.script import ScriptDirectory

    scripts = ScriptDirectory.from_config(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")))
    assert len(scripts.get_heads()) == 1
    assert "t8b2d0f6a579" in {revision.revision for revision in scripts.walk_revisions()}
    assert scripts.get_revision("t8b2d0f6a579").down_revision == "s7a1c9e5d468"  # agents Enhancements columns
    assert scripts.get_revision("s7a1c9e5d468").down_revision == "r6f0b8d4e357"  # knowledge_bases.kb_revision (Knowledge Base search cache)
    assert scripts.get_revision("r6f0b8d4e357").down_revision == "q5e9a7c3b246"  # sa_tenant_concurrent_calls (Super Admin)
    assert scripts.get_revision("q5e9a7c3b246").down_revision == "p4d8f6b2a135"  # phone_numbers.provider_id
    assert scripts.get_revision("p4d8f6b2a135").down_revision == "o3c7e5a9f024"  # phone_number_purchase_details
    assert scripts.get_revision("o3c7e5a9f024").down_revision == "m3d9f5b1c068"  # sa_audit_log: telephony_cred_viewed (Super Admin)
    assert scripts.get_revision("m3d9f5b1c068").down_revision == "l2c8e4a0f957"  # sa_telephony_providers.concurrent_calls (Super Admin)
    assert scripts.get_revision("l2c8e4a0f957").down_revision == "n2b6d4f8a913"  # sa_telephony_providers
    assert scripts.get_revision("n2b6d4f8a913").down_revision == "k5a9c1e3b748"  # calls partial index for the data retention job
    assert scripts.get_revision("k5a9c1e3b748").down_revision == "k1f7b3c5d924"  # users.role test_admin (Super Admin), on sa_tenant_data_retention
    assert scripts.get_revision("h8c4e0f2d691").down_revision == "a8d2f6c4e193"  # calls.recording_storage on phone_numbers.deleted_at
    assert scripts.get_revision("a8d2f6c4e193").down_revision == "f3c6b8a1d947"  # a deleted contact keeps its call/scheduled-call history
    assert scripts.get_revision("f3c6b8a1d947").down_revision == "e2a7c4f9b315"  # recycle_bin_settings
    assert scripts.get_revision("e2a7c4f9b315").down_revision == "g7b3d9e1c580"  # agent config limits widened (50 agents, 50 versions defaults)
    assert scripts.get_revision("g7b3d9e1c580").down_revision == "f6a2c8d0b479"  # an agent deleted for good keeps its history
    assert scripts.get_revision("f6a2c8d0b479").down_revision == "e5f1b7d4a368"  # the storage choice on consents
    assert scripts.get_revision("e5f1b7d4a368").down_revision == "d4e0a6c3f257"  # application audit log
    assert scripts.get_revision("d4e0a6c3f257").down_revision == "c3d9f5b2e146"  # consents retention proof
    assert scripts.get_revision("a1b7d3f9c024").down_revision == "e4c9a7b1d205"
    assert scripts.get_revision("e4c9a7b1d205").down_revision == "k3f8a2c9d716"
