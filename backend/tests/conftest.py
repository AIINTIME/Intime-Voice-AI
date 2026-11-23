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
    )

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
