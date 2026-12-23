import importlib
import inspect
import os
import pkgutil
import sys
import uuid
from types import SimpleNamespace

import pytest

# Make `app` importable regardless of the cwd pytest was invoked from.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture(autouse=True)
def _no_real_email(monkeypatch):
    """app/services/email_service.py sends through Mailtrap's real API, and backend/.env (loaded by
    Settings' own env_file=".env") carries a real MAILTRAP_API_TOKEN for local dev — without this, any
    test that creates a user or requests a password reset would make a real outbound network call.
    Forced off by default here; a test that wants to verify a send fires re-enables it itself
    (monkeypatch.setattr(settings, "mailtrap_api_token", ...), same as tests/test_email_service.py)."""
    from app.config import settings

    monkeypatch.setattr(settings, "mailtrap_api_token", None)


@pytest.fixture(autouse=True)
def _kb_cache_and_latency_switches_off(monkeypatch):
    """backend/.env on a developer PC may switch the Knowledge Base cache on (VOICE_CACHE_ENABLED) or the latency debugging on
    (LATENCY_LOGGING_ENABLED). Tests that patch the old search function then bypass their own patch and fail locally while CI, which has no
    .env, passes. Forced off by default here, same pattern as _no_real_email; tests/test_kbcache*.py and tests/test_turn_latency.py set
    what they need themselves (their own autouse fixture runs after this one)."""
    from app.config import settings

    monkeypatch.setattr(settings, "voice_cache_enabled", False)
    monkeypatch.setattr(settings, "voice_exact_cache_enabled", False)
    monkeypatch.setattr(settings, "latency_logging_enabled", False)


@pytest.fixture(autouse=True)
def _no_real_firebase(monkeypatch):
    """app/services/firebase_auth.py talks to Firebase's real Identity Toolkit REST API, and
    backend/.env (loaded by Settings' own env_file=".env") carries a real FIREBASE_API_KEY for local
    dev — without this, any test that logs in or changes a password would make a real outbound network
    call (and could create real accounts in the real Firebase project). Forced off by default here,
    same pattern as _no_real_email above; firebase_auth.configured() then returns False and every call
    raises FirebaseUnavailable, which app/services/auth.py already treats as fall-back-to-local-hash."""
    from app.config import settings

    monkeypatch.setattr(settings, "firebase_api_key", None)


@pytest.fixture(autouse=True)
def _audit_log_off_by_default(monkeypatch):
    """The application audit log (app/services/audit.py) writes to `app_audit_log`, a PostgreSQL table with triggers. The unit tests run on
    SQLite tables built by each test, which do not have it, so writing is switched off for them. tests/test_audit_log.py switches it on
    (`audit.ENABLED = True`) and builds the table itself."""
    from app.services import audit

    monkeypatch.setattr(audit, "ENABLED", False)


@pytest.fixture(autouse=True)
def _every_new_test_company_has_every_page():
    """A company has only the pages the platform (the Super Admin application) switched on for it, in `sa_tenant_page_access`
    (app/services/access.py::company_levels). Without a row a page is closed for everyone in the company, the Admin too.

    Almost every test is about something else (tenancy, consent, sign-in, records) and just needs a company that works, so
    each Tenant a test creates gets all pages at Edit, written to the real table when the session flushes. A test about the
    page ceiling itself changes that with `set_company_pages` (tests/company_pages.py)."""
    from sqlalchemy import event, inspect
    from sqlalchemy.orm import Session

    from app.models.access import Page, TenantPageAccess
    from app.models.catalogue import CATALOGUE, page_id
    from app.models.tenant import Tenant

    def before_flush(session, flush_context, instances):
        pending_pages = {o.key for o in session.new if isinstance(o, Page)}
        for obj in list(session.new):
            if not isinstance(obj, Tenant):
                continue
            tables = inspect(session.connection()).get_table_names()  # the session's own connection: a second one would roll its transaction back on a shared SQLite connection
            if "pages" not in tables or "sa_tenant_page_access" not in tables:
                continue  # a test that builds only a few tables and never asks which pages anyone has
            if obj.id is None:
                obj.id = uuid.uuid4()
            with session.no_autoflush:
                for order, page in enumerate(CATALOGUE):
                    if page.key not in pending_pages and session.get(Page, page_id(page.key)) is None:
                        session.add(Page(id=page_id(page.key), key=page.key, name=page.name, sort_order=order, admin_only=page.admin_only))
                        pending_pages.add(page.key)
                    session.add(TenantPageAccess(tenant_id=obj.id, page_id=page_id(page.key), level="edit", granted_by="tests"))

    event.listen(Session, "before_flush", before_flush)
    yield
    event.remove(Session, "before_flush", before_flush)


@pytest.fixture(autouse=True)
def _reset_login_limits():
    """login_limits (app/services/login_limits.py) is a module-global in-memory counter, so without
    this every test file hitting POST /api/auth/login shares one process-wide failure count — several
    files' tests would otherwise accumulate towards the same IP bucket and start seeing a spurious 429
    partway through an unrelated test. Cheap and harmless for tests that never touch login."""
    from app.services import login_limits

    login_limits.reset()
    yield
    login_limits.reset()


@pytest.fixture()
def legacy_tenancy(monkeypatch):
    """For the older unit tests that call a route function DIRECTLY with a mock session and no signed-in caller.

    Those tests are about what the route does (rules, providers, files), not about tenancy. This gives every router function
    an Admin-like caller as the default for its `ctx` argument and swaps the tenant helpers for plain equivalents
    (`get_scoped` -> db.get, `scope` -> no filter, `stamp_new` -> no-op), so the tests keep testing exactly what they did.
    Tenancy itself is tested for real in test_tenancy.py, test_tenant_guard.py, test_route_enforcement.py and the end-to-end
    runs against PostgreSQL."""
    from sqlalchemy import select

    import app.routers as routers_pkg
    from app.models.access import PAGE_KEYS
    from app.models.phone_number import PhoneNumber
    from app.models.tenant import DEFAULT_TENANT_ID

    admin = SimpleNamespace(id=uuid.uuid4(), name="Admin", role="admin", tenant_id=DEFAULT_TENANT_ID)
    fake_ctx = SimpleNamespace(
        user=admin,
        tenant=SimpleNamespace(id=DEFAULT_TENANT_ID, name="Intime IT Services", slug="intime-it-services"),
        tenant_id=DEFAULT_TENANT_ID,
        is_admin=True,
        pages=frozenset(PAGE_KEYS),
        caps=frozenset(),  # the platform has lowered no tab or button to View
        is_view_only=lambda key: False,
    )

    from app.config import settings
    from app.services import kb_limits

    # The Knowledge Base permission and limits are read from the database (sa_kb_details); the mock session cannot answer, so these tests run
    # with the limits not enforced and the global size cap. The rules are tested in test_kb_limits.py.
    monkeypatch.setattr(
        kb_limits,
        "get_limits",
        lambda db, tenant_id: kb_limits.KbLimits(enforced=False, enabled=True, max_file_mb=settings.kb_max_upload_mb, max_files=None),
    )

    from app.services import agent_limits

    # The agent and version limits are read from the database (sa_tenant_agent_config); the mock session cannot answer, so these tests run
    # with the limits not enforced. The rules are tested in test_agent_recycle_limits.py.
    monkeypatch.setattr(agent_limits, "get_limits", lambda db, tenant_id: agent_limits.AgentLimits(enforced=False, max_agents=None, max_versions_per_agent=None))

    for info in pkgutil.iter_modules(routers_pkg.__path__):
        module = importlib.import_module(f"app.routers.{info.name}")
        if hasattr(module, "get_scoped"):
            monkeypatch.setattr(module, "get_scoped", lambda db, model, record_id, ctx: db.get(model, record_id))
        if hasattr(module, "scope"):
            monkeypatch.setattr(module, "scope", lambda stmt, model, ctx: stmt)
        if hasattr(module, "stamp_new"):
            monkeypatch.setattr(module, "stamp_new", lambda ctx, record: record)
        if hasattr(module, "_number_taken"):
            monkeypatch.setattr(module, "_number_taken", lambda db, number: bool(db.scalar(select(PhoneNumber).where(PhoneNumber.number == number))))
        for _, fn in inspect.getmembers(module, inspect.isfunction):
            if fn.__module__ != module.__name__:
                continue
            params = list(inspect.signature(fn).parameters.values())
            for index, param in enumerate(params):
                if param.name != "ctx" or type(param.default).__name__ != "Depends":
                    continue
                if param.kind is inspect.Parameter.KEYWORD_ONLY:
                    kw = dict(fn.__kwdefaults__ or {})
                    kw["ctx"] = fake_ctx
                    monkeypatch.setattr(fn, "__kwdefaults__", kw)
                else:
                    defaults = list(fn.__defaults__ or ())
                    offset = len(params) - len(defaults)
                    positional = [p for p in params if p.kind is not inspect.Parameter.KEYWORD_ONLY]
                    slot = positional.index(param) - (len(positional) - len(defaults))
                    if slot >= 0:
                        defaults[slot] = fake_ctx
                        monkeypatch.setattr(fn, "__defaults__", tuple(defaults))
    return fake_ctx


@pytest.fixture()
def no_call_authorisation(monkeypatch):
    """The outbound-call route checks who may call and with which agent in the database; unit tests that stub the rest of the
    route skip that step (it is covered by the end-to-end runs and test_route_enforcement.py)."""
    from app.routers import outbound

    monkeypatch.setattr(outbound, "_authorise_call", lambda caller, agent_id: None)
