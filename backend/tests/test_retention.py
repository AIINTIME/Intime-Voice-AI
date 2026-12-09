"""Retention (Settings > Personalization): may the Super Admin application restore the company's purged tools and knowledge bases?
(app/services/retention.py, app/routers/retention.py, the purge routes of tools and knowledge bases, the `consents` table.)

  * the choice is one value per company, kept on the Admins' consent rows, NULL (off) until an Admin saves it
  * a purge reads the box at that moment: on keeps the row, off deletes it for real (a knowledge base with its documents,
    vectors and links); a failed vector delete deletes nothing
  * unchecking deletes the purged items that are still held, only after a confirmation, only that company's, never what is
    still in the company's own recycle bin
  * checking starts tracking from that moment: an item purged earlier is not restorable by the Super Admin
  * only an Admin can change it; a User sees it read-only; another company is never touched
  * the agreement logic is not changed by any of this

Runs the real routes on in-memory SQLite (the fixture of test_agent_tab_caps.py)."""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
import sqlalchemy as sa
from sqlalchemy import MetaData, select

from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.models.tool import Tool
from app.models.user import CONSENT_VERSION, RETENTION_CONSENT_VERSION, Consent, User
from app.services import auth as svc
from app.services import consent as consent_service
from app.services import retention

# The fixture and helpers of the tab tests: a real app on in-memory SQLite, one company, one Admin.
from test_agent_tab_caps import _secret, _status, env  # noqa: F401  (fixtures are used by name)

OTHER_TENANT = uuid.UUID("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")  # with letters: SQLite turns an all-digit uuid into a number
PW = "Passw0rd!x"
URL = "/api/settings/retention"


@pytest.fixture(autouse=True)
def _tables(env):
    """The shared fixture builds the access and login tables: add the consents, tools and knowledge base tables to the same database,
    and give the Admin the agreement acceptance every Admin has before using the app."""
    md = MetaData()
    sa.Table("agents", md, sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True))  # only so the link table's foreign key resolves
    for parent in (Tenant.__table__, User.__table__):
        parent.to_metadata(md)
    copies = [t.to_metadata(md) for t in (Consent.__table__, Tool.__table__, KnowledgeBase.__table__, KnowledgeDocument.__table__, AgentKnowledgeBase.__table__)]
    for copy in copies:
        for col in copy.columns:
            if col.server_default is not None and "gen_random_uuid" in str(col.server_default.arg):
                col.server_default = None
    md.create_all(env.maker.kw["bind"], tables=copies)
    _accept(env, "admin@x.com")


def _user_id(env, email):
    with env.maker() as s:
        return s.scalar(select(User.id).where(User.email == email))


def _accept(env, email, tenant=DEFAULT_TENANT_ID, when=None):
    with env.maker() as s:
        s.add(Consent(id=uuid.uuid4(), user_id=_user_id(env, email), tenant_id=tenant, version=CONSENT_VERSION, action="accepted", email=email, created_at=when or datetime.now(timezone.utc)))
        s.commit()


def _second_admin(env, name="boss"):
    with env.maker() as s:
        user = svc.create_password_user(s, email=f"{name}@x.com", name=name, password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        s.commit()
        token = svc.issue_tokens(s, user).access_token
        s.commit()
    _accept(env, f"{name}@x.com")
    return {"Authorization": f"Bearer {token}"}


def _form(**over):
    """The consent form a person fills in when turning a box on."""
    form = {"organisationName": "Intime IT Services", "designation": "Director", "agree": True, "version": RETENTION_CONSENT_VERSION}
    form.update(over)
    return form


def _put(env, tools, kb, confirm=False, headers=None, consent="form"):
    """A save. By default it carries a valid consent form (needed only when a box is turned on); consent=None sends none."""
    body = {"toolsConsent": tools, "kbConsent": kb, "confirmDelete": confirm}
    if consent is not None:
        body["consent"] = _form() if consent == "form" else consent
    return env.client.put(URL, json=body, headers=headers or env.admin)


def _get(env, headers=None):
    return env.client.get(URL, headers=headers or env.admin)


def _tool(env, name="t", tenant=DEFAULT_TENANT_ID, deleted=False, removed_at=None):
    tool_id = uuid.uuid4()
    with env.maker() as s:
        if tenant != DEFAULT_TENANT_ID and s.get(Tenant, tenant) is None:
            s.add(Tenant(id=tenant, name="Other", slug="other", status="active"))
            s.flush()
        s.add(Tool(id=tool_id, name=name, description="d", url="https://hooks.example.com/x", tenant_id=tenant, headers=[], parameters=[],
                   deleted_at=datetime.now(timezone.utc) if deleted or removed_at else None, removed_at=removed_at))
        s.commit()
    return tool_id


def _kb(env, name="kb", tenant=DEFAULT_TENANT_ID, deleted=False, purged_at=None, docs=2):
    kb_id = uuid.uuid4()
    with env.maker() as s:
        if tenant != DEFAULT_TENANT_ID and s.get(Tenant, tenant) is None:
            s.add(Tenant(id=tenant, name="Other", slug="other", status="active"))
            s.flush()
        s.add(KnowledgeBase(id=kb_id, name=name, client="c", tenant_id=tenant, deleted_at=datetime.now(timezone.utc) if deleted or purged_at else None, purged_at=purged_at))
        s.flush()
        for i in range(docs):
            s.add(KnowledgeDocument(id=uuid.uuid4(), collection_id=kb_id, filename=f"f{i}.txt", size_bytes=1, storage_url=f"kb/{kb_id}/f{i}", tenant_id=tenant))
        s.add(AgentKnowledgeBase(agent_id=uuid.uuid4(), collection_id=kb_id, tenant_id=tenant))
        s.commit()
    return kb_id


def _count(env, model, **where):
    with env.maker() as s:
        stmt = select(sa.func.count()).select_from(model)
        for key, value in where.items():
            stmt = stmt.where(getattr(model, key) == value)
        return s.scalar(stmt)


def _remove_tool(env, tool_id):
    return env.client.post(f"/api/tools/{tool_id}/remove", headers=env.admin)


def _purge_kb(env, kb_id):
    return env.client.delete(f"/api/kb/collections/{kb_id}/purge", headers=env.admin)


@pytest.fixture()
def vectors(monkeypatch):
    """A fake search service and file store: records what was deleted, can be made to fail."""
    from app.services import storage, vector_store

    calls = SimpleNamespace()
    calls.deleted_prefixes, calls.files, calls.fail = [], [], False

    def fake_delete(prefix, namespace=None, tenant_id=None):
        if calls.fail:
            raise RuntimeError("pinecone down")
        calls.deleted_prefixes.append((prefix, namespace, tenant_id))

    monkeypatch.setattr(vector_store, "delete_by_prefix", fake_delete)
    monkeypatch.setattr(storage, "delete_kb_document", lambda url, tenant_id=None: calls.files.append(url))
    return calls


# ---------------------------------------------------------------- reading and saving the choice
def test_nothing_set_means_both_boxes_are_off_and_an_admin_can_change_them(env):
    body = _get(env).json()
    assert body == {"available": True, "toolsConsent": False, "kbConsent": False, "toolsConsentUpdatedAt": None, "kbConsentUpdatedAt": None, "canChange": True,
                    "toolsConsentBy": None, "toolsConsentVersion": None, "kbConsentBy": None, "kbConsentVersion": None}


def test_the_new_columns_are_null_on_the_agreement_row_until_something_is_saved(env):
    with env.maker() as s:
        row = s.scalar(select(Consent))
        assert (row.tools_consent, row.kb_consent, row.tools_consent_updated_at, row.kb_consent_updated_at) == (None, None, None, None)
        assert row.tenant_id == DEFAULT_TENANT_ID


def test_saving_sets_the_value_and_its_date_and_reading_gives_it_back(env):
    assert _put(env, True, False).status_code == 200
    body = _get(env).json()
    assert body["toolsConsent"] is True and body["kbConsent"] is False
    assert body["toolsConsentUpdatedAt"] and body["kbConsentUpdatedAt"]


def test_saving_the_same_value_again_keeps_its_old_date(env):
    _put(env, True, True)
    first = _get(env).json()
    second = _put(env, True, True).json()
    assert second["toolsConsentUpdatedAt"] == first["toolsConsentUpdatedAt"] and second["kbConsentUpdatedAt"] == first["kbConsentUpdatedAt"]


def test_only_the_box_that_changed_gets_a_new_date(env):
    _put(env, True, True)
    before = _get(env).json()
    after = _put(env, True, False).json()
    assert after["toolsConsentUpdatedAt"] == before["toolsConsentUpdatedAt"]
    assert after["kbConsentUpdatedAt"] != before["kbConsentUpdatedAt"] and after["kbConsent"] is False


def test_a_save_is_an_update_never_a_new_consent_row(env):
    before = _count(env, Consent)
    _put(env, True, True)
    assert _count(env, Consent) == before


def test_the_value_is_written_on_every_admins_newest_row_so_one_admin_leaving_loses_nothing(env):
    other = _second_admin(env)
    _put(env, True, True)
    with env.maker() as s:
        rows = s.scalars(select(Consent)).all()
        assert len(rows) == 2 and all(r.tools_consent is True and r.kb_consent is True for r in rows)
        s.query(Consent).filter(Consent.user_id == _user_id(env, "admin@x.com")).delete()  # the first Admin is deleted (their rows go)
        s.commit()
    assert _get(env, other).json()["toolsConsent"] is True


def test_the_newest_date_wins_when_rows_disagree(env):
    _put(env, True, True)
    with env.maker() as s:  # an old row from an older save still says off
        s.add(Consent(id=uuid.uuid4(), user_id=_user_id(env, "admin@x.com"), tenant_id=DEFAULT_TENANT_ID, version="old", action="accepted", email="a", created_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
                      tools_consent=False, tools_consent_updated_at=datetime(2026, 1, 1, tzinfo=timezone.utc)))
        s.commit()
    assert _get(env).json()["toolsConsent"] is True


def test_the_choice_belongs_to_the_company_not_to_the_admin_who_saved_it(env):
    other = _second_admin(env)
    _put(env, True, False, headers=other)
    assert _get(env).json()["toolsConsent"] is True and _get(env, other).json()["toolsConsent"] is True


def test_another_company_has_its_own_choice(env):
    _put(env, True, True)
    with env.maker() as s:
        s.add(Tenant(id=OTHER_TENANT, name="Other", slug="other", status="active"))
        s.commit()
        assert retention.get_retention(s, OTHER_TENANT) == retention.Retention(None, None, None, None)
        assert retention.keep_after_purge(s, OTHER_TENANT, retention.KIND_TOOLS) is False
        assert retention.keep_after_purge(s, DEFAULT_TENANT_ID, retention.KIND_TOOLS) is True


def test_a_user_sees_the_card_read_only_and_cannot_change_it(env):
    user = env.person("ann", {"settings.personalization": "edit"})  # even a User with Edit on the page
    assert _get(env, user).json()["canChange"] is False
    assert _put(env, True, True, headers=user).status_code == 403
    assert _get(env).json()["toolsConsent"] is False  # nothing changed


def test_a_user_with_no_access_to_the_page_cannot_read_it(env):
    user = env.person("bob", {"agent_studio.tools": "view"})
    assert _get(env, user).status_code == 403


def test_login_is_required(env):
    assert env.client.get(URL).status_code in (401, 403) and env.client.put(URL, json={"toolsConsent": True, "kbConsent": True}).status_code in (401, 403)


def test_without_the_database_update_the_card_says_not_available_and_cannot_save(env):
    with env.maker() as s:
        s.execute(sa.text("DROP TABLE consents"))
        s.commit()
    assert _get(env).json()["available"] is False
    assert _put(env, True, True).status_code in (401, 403, 503)  # the agreement gate is not enforced without the table, the save is refused


# ---------------------------------------------------------------- a purge reads the box
def test_tool_purge_with_the_box_off_deletes_the_row_for_real(env):
    tool_id = _tool(env, deleted=True)
    assert _remove_tool(env, tool_id).status_code == 204
    assert _count(env, Tool, id=tool_id) == 0


def test_tool_purge_with_the_box_on_keeps_the_row_for_the_super_admin(env):
    _put(env, True, False)
    tool_id = _tool(env, deleted=True)
    assert _remove_tool(env, tool_id).status_code == 204
    with env.maker() as s:
        row = s.get(Tool, tool_id)
        assert row is not None and row.removed_at is not None


def test_tool_box_does_not_control_knowledge_bases_and_the_other_way_round(env, vectors):
    _put(env, True, False)  # tools on, knowledge bases off
    kb_id = _kb(env, deleted=True)
    assert _purge_kb(env, kb_id).status_code == 204
    assert _count(env, KnowledgeBase, id=kb_id) == 0
    _put(env, False, True)
    tool_id = _tool(env, deleted=True)
    assert _remove_tool(env, tool_id).status_code == 204 and _count(env, Tool, id=tool_id) == 0


def test_kb_purge_with_the_box_on_keeps_everything(env, vectors):
    _put(env, False, True)
    kb_id = _kb(env, deleted=True)
    assert _purge_kb(env, kb_id).status_code == 204
    with env.maker() as s:
        assert s.get(KnowledgeBase, kb_id).purged_at is not None
    assert _count(env, KnowledgeDocument, collection_id=kb_id) == 2 and vectors.deleted_prefixes == [] and vectors.files == []


def test_kb_purge_with_the_box_off_deletes_row_documents_links_vectors_and_files(env, vectors):
    kb_id = _kb(env, deleted=True, docs=2)
    assert _purge_kb(env, kb_id).status_code == 204
    assert _count(env, KnowledgeBase, id=kb_id) == 0
    assert _count(env, KnowledgeDocument, collection_id=kb_id) == 0 and _count(env, AgentKnowledgeBase, collection_id=kb_id) == 0
    assert len(vectors.deleted_prefixes) == 2 and len(vectors.files) == 2
    assert all(prefix.endswith("#") and ns == str(kb_id) and tenant == DEFAULT_TENANT_ID for prefix, ns, tenant in vectors.deleted_prefixes)


def test_kb_purge_when_the_search_service_fails_deletes_nothing(env, vectors):
    vectors.fail = True
    kb_id = _kb(env, deleted=True)
    assert _purge_kb(env, kb_id).status_code == 502
    assert _count(env, KnowledgeBase, id=kb_id) == 1 and _count(env, KnowledgeDocument, collection_id=kb_id) == 2
    with env.maker() as s:
        assert s.get(KnowledgeBase, kb_id).purged_at is None  # still in the recycle bin: the user can restore or retry
    vectors.fail = False
    assert _purge_kb(env, kb_id).status_code == 204 and _count(env, KnowledgeBase, id=kb_id) == 0


def test_a_purge_never_deletes_another_companys_item(env, vectors):
    other_tool = _tool(env, tenant=OTHER_TENANT, deleted=True)
    other_kb = _kb(env, tenant=OTHER_TENANT, deleted=True)
    assert _remove_tool(env, other_tool).status_code == 404 and _purge_kb(env, other_kb).status_code == 404
    assert _count(env, Tool, id=other_tool) == 1 and _count(env, KnowledgeBase, id=other_kb) == 1


def test_without_the_database_update_a_purge_keeps_the_row_as_before(env):
    with env.maker() as s:
        s.execute(sa.text("DROP TABLE consents"))
        s.commit()
    tool_id = _tool(env, deleted=True)
    assert _remove_tool(env, tool_id).status_code == 204
    with env.maker() as s:
        assert s.get(Tool, tool_id).removed_at is not None  # never delete on a guess


# ---------------------------------------------------------------- unchecking
def _kept(env):
    """Turn both boxes on, purge one tool and one knowledge base while on, and leave one of each in the recycle bin."""
    _put(env, True, True)
    purged_tool, purged_kb = _tool(env, "p", deleted=True), _kb(env, "p", deleted=True)
    assert _remove_tool(env, purged_tool).status_code == 204 and _purge_kb(env, purged_kb).status_code == 204
    return purged_tool, purged_kb, _tool(env, "in-bin", deleted=True), _kb(env, "in-bin", deleted=True), _tool(env, "active")


def test_unchecking_without_confirming_changes_nothing_and_says_how_many(env, vectors):
    purged_tool, purged_kb, *_ = _kept(env)
    response = _put(env, False, True)
    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail["code"] == "retention_confirm_required" and detail["toolsToDelete"] == 1 and detail["kbToDelete"] == 0
    assert _count(env, Tool, id=purged_tool) == 1 and _get(env).json()["toolsConsent"] is True


def test_confirming_deletes_the_purged_items_of_that_box_only_and_saves(env, vectors):
    purged_tool, purged_kb, bin_tool, bin_kb, active_tool = _kept(env)
    assert _put(env, False, True, confirm=True).status_code == 200
    assert _count(env, Tool, id=purged_tool) == 0  # purged tool: gone
    assert _count(env, KnowledgeBase, id=purged_kb) == 1  # the knowledge base box is still on: kept
    assert _count(env, Tool, id=bin_tool) == 1 and _count(env, KnowledgeBase, id=bin_kb) == 1 and _count(env, Tool, id=active_tool) == 1  # never touched
    assert _get(env).json()["toolsConsent"] is False


def test_unchecking_the_knowledge_base_box_deletes_purged_knowledge_bases_with_their_data(env, vectors):
    purged_tool, purged_kb, bin_tool, bin_kb, _ = _kept(env)
    assert _put(env, True, False, confirm=True).status_code == 200
    assert _count(env, KnowledgeBase, id=purged_kb) == 0 and _count(env, KnowledgeDocument, collection_id=purged_kb) == 0
    assert len(vectors.deleted_prefixes) == 2
    assert _count(env, KnowledgeBase, id=bin_kb) == 1 and _count(env, KnowledgeDocument, collection_id=bin_kb) == 2  # the recycle bin is untouched
    assert _count(env, Tool, id=purged_tool) == 1


def test_unchecking_with_nothing_to_delete_needs_no_confirmation(env):
    _put(env, True, True)
    assert _put(env, False, False).status_code == 200
    assert _get(env).json()["toolsConsent"] is False and _get(env).json()["kbConsent"] is False


def test_unchecking_never_deletes_another_companys_purged_items(env, vectors):
    other_tool = _tool(env, tenant=OTHER_TENANT, removed_at=datetime.now(timezone.utc))
    other_kb = _kb(env, tenant=OTHER_TENANT, purged_at=datetime.now(timezone.utc))
    _kept(env)
    assert _put(env, False, False, confirm=True).status_code == 200
    assert _count(env, Tool, id=other_tool) == 1 and _count(env, KnowledgeBase, id=other_kb) == 1


def test_a_failed_delete_keeps_the_box_on_so_the_admin_can_try_again(env, vectors):
    _, purged_kb, *_ = _kept(env)
    vectors.fail = True
    assert _put(env, True, False, confirm=True).status_code == 502
    assert _get(env).json()["kbConsent"] is True and _count(env, KnowledgeBase, id=purged_kb) == 1
    vectors.fail = False
    assert _put(env, True, False, confirm=True).status_code == 200 and _count(env, KnowledgeBase, id=purged_kb) == 0


def test_items_purged_before_the_feature_are_left_alone_until_a_box_is_unchecked(env):
    legacy = _tool(env, removed_at=datetime.now(timezone.utc) - timedelta(days=30))  # purged long ago, the box was never on
    assert _put(env, False, False).status_code == 200  # never on, so this is not an uncheck
    assert _count(env, Tool, id=legacy) == 1


# ---------------------------------------------------------------- checking starts tracking from that moment
def test_an_item_purged_before_the_box_was_turned_on_is_not_restorable_one_purged_after_is(env):
    legacy = _tool(env, "old", removed_at=datetime.now(timezone.utc) - timedelta(days=30))
    _put(env, True, False)
    fresh = _tool(env, "new", deleted=True)
    assert _remove_tool(env, fresh).status_code == 204
    since = _get(env).json()["toolsConsentUpdatedAt"]
    with env.maker() as s:
        since_dt = datetime.fromisoformat(since.replace("Z", "+00:00"))
        legacy_at, fresh_at = s.get(Tool, legacy).removed_at, s.get(Tool, fresh).removed_at
        restorable = lambda at: (at.replace(tzinfo=timezone.utc) if at.tzinfo is None else at) >= (since_dt.replace(tzinfo=timezone.utc) if since_dt.tzinfo is None else since_dt)  # noqa: E731
        assert not restorable(legacy_at) and restorable(fresh_at)


def test_turning_the_box_off_and_on_again_starts_a_new_period(env):
    _put(env, True, False)
    first = _get(env).json()["toolsConsentUpdatedAt"]
    _put(env, False, False)
    _put(env, True, False)
    assert _get(env).json()["toolsConsentUpdatedAt"] > first


# ---------------------------------------------------------------- the agreement logic is untouched
def test_saving_the_choice_does_not_change_the_agreement_state(env):
    me_before = env.client.get("/api/auth/me", headers=env.admin).json()["consent"]
    _put(env, True, True)
    me_after = env.client.get("/api/auth/me", headers=env.admin).json()["consent"]
    assert me_before["accepted"] is True and me_after == me_before


def test_withdrawing_and_accepting_again_adds_plain_rows_and_keeps_the_choice(env):
    _put(env, True, True)
    with env.maker() as s:
        admin = s.scalar(select(User).where(User.email == "admin@x.com"))
        assert consent_service.withdraw(s, admin) is True
        s.commit()
        consent_service.accept(s, admin, "Intime", "Head")
        s.commit()
        rows = s.scalars(select(Consent).where(Consent.user_id == admin.id).order_by(Consent.created_at)).all()
        assert [r.action for r in rows] == ["accepted", "withdrawn", "accepted"]
        assert all(r.tenant_id == DEFAULT_TENANT_ID for r in rows)
        assert (rows[1].tools_consent, rows[2].tools_consent) == (None, None)  # new agreement rows carry NULLs
    body = _get(env).json()
    assert body["toolsConsent"] is True and body["kbConsent"] is True  # still read from the older row
    assert env.client.get("/api/auth/me", headers=env.admin).json()["consent"]["accepted"] is True


# ---------------------------------------------------------------- the service on its own (no session guard to lean on)
def test_the_service_names_the_company_itself_so_it_is_safe_on_an_unguarded_session(env, vectors):
    """The route tests run on a session the tenant guard already limits. Background code has no guard, so the service must filter alone."""
    other_tool = _tool(env, tenant=OTHER_TENANT, removed_at=datetime.now(timezone.utc))
    other_kb = _kb(env, tenant=OTHER_TENANT, purged_at=datetime.now(timezone.utc))
    own_tool = _tool(env, removed_at=datetime.now(timezone.utc))
    with env.maker() as s:  # a plain session: nothing bound to a company
        admin = s.scalar(select(User).where(User.email == "admin@x.com"))
        retention.set_retention(s, admin, DEFAULT_TENANT_ID, True, True, consent=retention.ConsentEvidence("Intime", "Director", True, RETENTION_CONSENT_VERSION))  # turn both on
        assert retention.count_purged(s, DEFAULT_TENANT_ID, retention.KIND_TOOLS) == 1
        result = retention.set_retention(s, admin, DEFAULT_TENANT_ID, False, False, confirm=True)
        assert (result.deleted_tools, result.deleted_kb) == (1, 0)
    assert _count(env, Tool, id=own_tool) == 0
    assert _count(env, Tool, id=other_tool) == 1 and _count(env, KnowledgeBase, id=other_kb) == 1


# ---------------------------------------------------------------- the consent form: who agreed, and the proof kept
def _proof_rows(env):
    with env.maker() as s:
        return s.scalars(select(Consent).order_by(Consent.created_at)).all()


def test_turning_a_box_on_needs_the_consent_and_nothing_is_saved_without_it(env):
    r = _put(env, True, False, consent=None)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "retention_consent_required"
    assert r.json()["detail"]["kinds"] == ["tools"] and r.json()["detail"]["version"] == RETENTION_CONSENT_VERSION
    body = _get(env).json()
    assert body["toolsConsent"] is False and body["toolsConsentUpdatedAt"] is None
    row = _proof_rows(env)[0]
    assert (row.tools_consent, row.tools_consent_proof, row.kb_consent_proof) == (None, None, None)


@pytest.mark.parametrize(
    "form",
    [
        {"agree": False},
        {"organisationName": ""},
        {"organisationName": " a "},
        {"designation": ""},
        {"version": "1999-01-01"},
        {"version": ""},
    ],
)
def test_an_incomplete_or_stale_consent_is_refused_and_nothing_is_saved(env, form):
    r = _put(env, True, True, consent=_form(**form))
    assert r.status_code == 409 and r.json()["detail"]["code"] == "retention_consent_required"
    assert sorted(r.json()["detail"]["kinds"]) == ["kb", "tools"]
    assert _get(env).json()["toolsConsent"] is False
    assert _proof_rows(env)[0].tools_consent_proof is None


def test_a_valid_consent_stores_who_what_wording_and_where_for_the_box_turned_on(env):
    r = env.client.put(URL, json={"toolsConsent": True, "kbConsent": False, "consent": _form()}, headers={**env.admin, "user-agent": "TestBrowser/1.0"})
    assert r.status_code == 200
    row = _proof_rows(env)[0]
    proof = row.tools_consent_proof
    assert proof["state"] == "granted" and proof["email"] == "admin@x.com" and proof["version"] == RETENTION_CONSENT_VERSION
    assert proof["organisationName"] == "Intime IT Services" and proof["designation"] == "Director"
    assert proof["userAgent"] == "TestBrowser/1.0" and "ip" in proof and proof["at"]
    assert row.kb_consent_proof is None  # the box that was not turned on gets no proof
    assert row.kb_consent is False


def test_the_ip_and_browser_come_from_the_request_not_from_the_body(env):
    body = {"toolsConsent": True, "kbConsent": False, "consent": {**_form(), "ip": "6.6.6.6", "userAgent": "Forged"}}
    assert env.client.put(URL, json=body, headers={**env.admin, "user-agent": "Real/2"}).status_code == 200
    proof = _proof_rows(env)[0].tools_consent_proof
    assert proof["userAgent"] == "Real/2" and proof["ip"] != "6.6.6.6"


def test_each_box_keeps_its_own_proof(env):
    _put(env, True, False)
    first = _proof_rows(env)[0].tools_consent_proof
    _put(env, True, True, consent=_form(designation="Founder"))
    row = _proof_rows(env)[0]
    assert row.tools_consent_proof == first  # unchanged box: its proof is not touched
    assert row.kb_consent_proof["designation"] == "Founder" and row.kb_consent_proof["state"] == "granted"


def test_saving_the_same_value_again_needs_no_consent_and_keeps_the_proof(env):
    _put(env, True, True)
    before = _proof_rows(env)[0].tools_consent_proof
    assert _put(env, True, True, consent=None).status_code == 200
    assert _proof_rows(env)[0].tools_consent_proof == before


def test_unchecking_needs_no_consent_and_the_proof_says_who_withdrew_and_how_many_were_deleted(env, vectors):
    _put(env, True, True)
    _tool(env, removed_at=datetime.now(timezone.utc))
    _tool(env, name="t2", removed_at=datetime.now(timezone.utc))
    r = _put(env, False, True, confirm=True, consent=None)
    assert r.status_code == 200
    row = _proof_rows(env)[0]
    assert row.tools_consent_proof["state"] == "revoked" and row.tools_consent_proof["itemsDeleted"] == 2
    assert row.tools_consent_proof["email"] == "admin@x.com"
    assert row.kb_consent_proof["state"] == "granted"


def test_turning_a_box_on_again_after_unchecking_needs_a_fresh_consent(env):
    _put(env, True, False)
    _put(env, False, False)
    assert _put(env, True, False, consent=None).status_code == 409
    assert _put(env, True, False).status_code == 200
    assert _proof_rows(env)[0].tools_consent_proof["state"] == "granted"


def test_the_first_explicit_off_needs_no_consent_and_records_no_proof(env):
    assert _put(env, False, False, consent=None).status_code == 200
    row = _proof_rows(env)[0]
    assert (row.tools_consent, row.tools_consent_proof, row.kb_consent_proof) == (False, None, None)


def test_the_proof_is_written_on_every_admins_newest_row(env):
    boss = _second_admin(env)
    _put(env, True, False)
    rows = _proof_rows(env)
    assert len(rows) == 2 and all(r.tools_consent_proof and r.tools_consent_proof["state"] == "granted" for r in rows)
    with env.maker() as s:  # the Admin who gave it is removed: the proof survives on the other row
        s.delete(s.scalar(select(User).where(User.email == "admin@x.com")))
        s.commit()
    assert _get(env, headers=boss).json()["toolsConsentBy"] == "admin@x.com"


def test_an_admin_sees_who_gave_the_consent_but_never_the_ip_or_browser(env):
    _put(env, True, False)
    body = _get(env).json()
    assert body["toolsConsentBy"] == "admin@x.com" and body["toolsConsentVersion"] == RETENTION_CONSENT_VERSION
    assert body["kbConsentBy"] is None  # that box is off
    text = _get(env).text.lower()
    assert "ip" not in body and "useragent" not in text and "testclient" not in text


def test_the_proof_is_not_shown_to_a_user_who_can_only_read_the_card(env):
    _put(env, True, True)
    user = env.person("ann", {"settings.personalization": "view"})
    body = _get(env, user).json()
    assert body["toolsConsent"] is True  # the choice itself is visible
    assert body["toolsConsentBy"] is None and body["kbConsentBy"] is None and "admin@x.com" not in _get(env, user).text


def test_another_company_does_not_inherit_the_proof(env):
    _put(env, True, True)
    with env.maker() as s:
        s.add(Tenant(id=OTHER_TENANT, name="Other", slug="other", status="active"))
        s.flush()
        s.add(Consent(id=uuid.uuid4(), user_id=_user_id(env, "admin@x.com"), tenant_id=OTHER_TENANT, version=CONSENT_VERSION, action="accepted", email="o@x.com"))
        s.commit()
        other = retention.get_retention(s, OTHER_TENANT)
    assert (other.tools, other.tools_proof, other.kb_proof) == (None, None, None)


def test_consent_does_not_change_the_agreement_state(env):
    _put(env, True, True)
    me = env.client.get("/api/auth/me", headers=env.admin).json()
    assert me["consent"]["accepted"] is True and me["consent"]["version"] == CONSENT_VERSION
    assert [r.action for r in _proof_rows(env)] == ["accepted"]  # no row was added


# ---------------------------------------------------------------- the audit log (app/services/audit.py, table app_audit_log)
@pytest.fixture()
def audit_rows(env, monkeypatch):
    """Switch the application audit log on, with its table on the same in-memory database, and return a reader for the rows."""
    from app.models.app_audit_log import AppAuditLog
    from app.services import audit

    md = MetaData()
    copy = AppAuditLog.__table__.to_metadata(md)
    for col in copy.columns:
        col.server_default = None
    md.create_all(env.maker.kw["bind"], tables=[copy])
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", env.maker)

    def read(**where):
        with env.maker() as s:
            stmt = select(AppAuditLog)
            for key, value in where.items():
                stmt = stmt.where(getattr(AppAuditLog, key) == value)
            return s.scalars(stmt).all()

    return read


def test_a_save_writes_one_audit_row_with_before_after_and_the_consent_version(env, audit_rows):
    assert _put(env, True, False).status_code == 200
    (row,) = audit_rows(action="retention.changed")
    assert (row.outcome, row.actor_email, row.tenant_id, row.entity_type) == ("success", "admin@x.com", DEFAULT_TENANT_ID, "company")
    assert row.details["tools"] == {"from": None, "to": True} and row.details["knowledgeBase"] == {"from": None, "to": False}
    assert row.details["turnedOn"] == ["tools"] and row.details["turnedOff"] == []
    assert row.details["consentVersion"] == RETENTION_CONSENT_VERSION
    assert (row.details["organisationName"], row.details["designation"]) == ("Intime IT Services", "Director")
    assert row.route == "PUT /api/settings/retention"
    assert audit_rows(action="api.put") == []  # the service wrote its own row, so the middleware added none


def test_a_refused_save_leaves_no_retention_row_only_the_generic_refusal(env, audit_rows):
    assert _put(env, True, False, consent=None).status_code == 409  # a box turned on without a consent form
    assert audit_rows(action="retention.changed") == []
    (row,) = audit_rows(action="api.put")
    assert (row.outcome, row.reason) == ("failure", "http_409")


def test_unchecking_with_confirmation_writes_a_row_for_every_item_destroyed_and_one_for_the_change(env, vectors, audit_rows):
    _put(env, True, True)
    tool = _tool(env, "invoice-tool", removed_at=datetime.now(timezone.utc))
    kb = _kb(env, "contracts", purged_at=datetime.now(timezone.utc))
    assert _put(env, False, False, confirm=True).status_code == 200
    deleted = {r.entity_type: r for r in audit_rows(action="retention.item_deleted")}
    assert set(deleted) == {"tool", "knowledge_base"}
    assert deleted["tool"].entity_id == str(tool) and deleted["tool"].details == {"kind": "tools", "name": "invoice-tool"}
    assert deleted["knowledge_base"].entity_id == str(kb) and deleted["knowledge_base"].details["name"] == "contracts"
    changed = audit_rows(action="retention.changed")[-1]
    assert changed.details["turnedOff"] == ["tools", "kb"] and changed.details["deletedTools"] == 1 and changed.details["deletedKnowledgeBases"] == 1
    assert changed.details["consentVersion"] is None


def test_a_failed_vector_delete_leaves_no_item_deleted_row_and_no_new_change_row(env, vectors, audit_rows):
    _put(env, True, True)
    _kb(env, "contracts", purged_at=datetime.now(timezone.utc))
    vectors.fail = True
    assert _put(env, True, False, confirm=True).status_code == 502
    assert audit_rows(action="retention.item_deleted") == []
    assert [r.details["tools"]["to"] for r in audit_rows(action="retention.changed")] == [True]  # only the first save


def test_audit_rows_belong_to_the_company_that_made_the_change(env, audit_rows):
    _put(env, True, False)
    assert {r.tenant_id for r in audit_rows()} == {DEFAULT_TENANT_ID}
