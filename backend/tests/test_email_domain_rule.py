"""The email domain rule: a User an Admin adds must have an email at the company's domain.

The company's domain is the domain of its active Admins' own addresses. Free and personal mail providers are never a company
domain: a company whose Admins all use one has no rule. Exact domain, any case; a plus-address passes. Runs on in-memory
SQLite (users, tenants, access) like test_user_admin."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, func, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, UserPageAccess  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services import team  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402

PW = "correct horse"
GMAIL_CO = uuid.uuid4()


@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture()
def env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, ResourceAssignment.__table__, AuthIdentity.__table__, RefreshToken.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    maker = sessionmaker(bind=engine)
    with maker() as s:
        seed_catalogue(s)
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Acme", slug="acme", status="active"))
        s.add(Tenant(id=GMAIL_CO, name="Beta Works", slug="beta-works", status="active"))
        s.commit()
        acme = svc.create_password_user(s, email="Asha@Acme.in", name="Asha", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        beta = svc.create_password_user(s, email="gopal@gmail.com", name="Gopal", password=PW, role="admin", tenant_id=GMAIL_CO)
        s.commit()
        tokens = {"acme": svc.issue_tokens(s, acme).access_token, "beta": svc.issue_tokens(s, beta).access_token}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    client = TestClient(app, raise_server_exceptions=False)
    yield client, {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker
    app.dependency_overrides.pop(get_db, None)


def _add(client, headers, email, name="New Person"):
    return client.post("/api/users", json={"name": name, "email": email, "password": PW}, headers=headers)


def _count(maker):
    with maker() as s:
        return s.scalar(select(func.count()).select_from(User))


# ---------------------------------------------------------------- the rule on its own

def test_email_domain_reads_the_part_after_the_at_sign():
    assert team.email_domain("Ravi@Acme.IN") == "acme.in"
    assert team.email_domain("a+b@mail.acme.in") == "mail.acme.in"
    assert team.email_domain("no-at-sign") == ""


def test_the_company_domain_is_the_domain_of_its_admins_without_free_mail(env):
    _, _, maker = env
    with maker() as s:
        assert team.allowed_email_domains(s, DEFAULT_TENANT_ID) == ["acme.in"]  # Asha@Acme.in, any case
        assert team.allowed_email_domains(s, GMAIL_CO) == []  # a Gmail Admin: no company domain, no rule
        # a second Admin at another company domain adds a domain; a free-mail Admin adds none
        svc.create_password_user(s, email="cfo@acme-finance.in", name="CFO", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        svc.create_password_user(s, email="x@outlook.com", name="X", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        s.commit()
        assert team.allowed_email_domains(s, DEFAULT_TENANT_ID) == ["acme-finance.in", "acme.in"]


def test_an_inactive_admin_does_not_count_and_users_never_count(env):
    _, _, maker = env
    with maker() as s:
        svc.create_password_user(s, email="old@old-co.in", name="Old", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID).is_active = False
        svc.create_password_user(s, email="ravi@somewhere-else.in", name="Ravi", password=PW, tenant_id=DEFAULT_TENANT_ID)  # a User
        s.commit()
        assert team.allowed_email_domains(s, DEFAULT_TENANT_ID) == ["acme.in"]


def test_every_free_mail_provider_in_the_list_is_lower_case_and_has_a_dot():
    assert all(d == d.lower() and "." in d for d in team.FREE_MAIL_DOMAINS)
    assert {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com"} <= team.FREE_MAIL_DOMAINS


# ---------------------------------------------------------------- adding a User

def test_a_user_at_the_company_domain_can_be_added(env):
    client, h, _ = env
    r = _add(client, h["acme"], "Ravi@ACME.in")
    assert r.status_code == 201 and r.json()["email"] == "ravi@acme.in"


def test_a_plus_address_at_the_company_domain_can_be_added(env):
    client, h, _ = env
    assert _add(client, h["acme"], "ravi+sales@acme.in").status_code == 201


@pytest.mark.parametrize("email", ["meera@gmail.com", "meera@acme.com", "meera@mail.acme.in", "meera@notacme.in", "meera@acme.in.evil.com"])
def test_a_user_at_another_domain_is_refused_and_nothing_is_created(env, email):
    client, h, maker = env
    before = _count(maker)
    r = _add(client, h["acme"], email)
    assert r.status_code == 422 and r.json()["detail"] == "Use an email address at your company's domain: @acme.in."
    assert _count(maker) == before


def test_several_company_domains_are_all_allowed_and_all_named_in_the_message(env):
    client, h, maker = env
    with maker() as s:
        svc.create_password_user(s, email="cfo@acme-finance.in", name="CFO", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        s.commit()
    assert _add(client, h["acme"], "a@acme-finance.in").status_code == 201
    assert _add(client, h["acme"], "b@acme.in").status_code == 201
    r = _add(client, h["acme"], "c@gmail.com")
    assert r.status_code == 422 and "@acme-finance.in or @acme.in" in r.json()["detail"]


def test_a_company_whose_admin_uses_free_mail_has_no_rule(env):
    client, h, _ = env
    for email in ("sita@yahoo.com", "ramu@whatever.example", "someone@gmail.com"):
        assert _add(client, h["beta"], email).status_code == 201, email


def test_the_rule_only_looks_at_the_domain_not_at_other_companies(env):
    client, h, _ = env
    assert _add(client, h["acme"], "ravi@acme.in").status_code == 201
    # the same email is still unique across every company (the rule does not change that)
    assert _add(client, h["beta"], "ravi@acme.in").status_code == 409


def test_a_malformed_address_is_left_to_the_normal_validation(env):
    client, h, _ = env
    assert _add(client, h["acme"], "not-an-email").status_code == 422


# ---------------------------------------------------------------- what the screen shows

def test_the_organization_endpoint_names_the_domain_so_the_form_can_say_it(env):
    client, h, _ = env
    assert client.get("/api/organization", headers=h["acme"]).json()["emailDomains"] == ["acme.in"]
    assert client.get("/api/organization", headers=h["beta"]).json()["emailDomains"] == []
