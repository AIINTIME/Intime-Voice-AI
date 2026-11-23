"""Hero page agent (AGENT_FOR_HERO_PAGE) and destination-aware caller number (services/livekit_inbound.py)."""

import uuid


from app.config import settings
from app.routers import public_demo as pd
from app.services import livekit_inbound as li


class _FakeDb:
    """Stands in for Session: `scalars(...)` returns the pre-ordered outbound numbers of the agent."""

    def __init__(self, numbers):
        self.numbers = numbers

    def scalars(self, *_a, **_k):
        return iter(self.numbers)


AGENT = uuid.uuid4()


def test_caller_number_matches_the_destination_country():
    db = _FakeDb(["+919876543210", "+14155550100"])  # Vobiz India (oldest), Twilio US
    assert li.resolve_outbound_caller_number(db, AGENT, "+919812345678") == "+919876543210"
    assert li.resolve_outbound_caller_number(db, AGENT, "+12025550123") == "+14155550100"


def test_no_matching_country_or_no_destination_uses_the_oldest_number():
    db = _FakeDb(["+919876543210", "+14155550100"])
    assert li.resolve_outbound_caller_number(db, AGENT, "+442071838750") == "+919876543210"
    assert li.resolve_outbound_caller_number(db, AGENT) == "+919876543210"
    assert li.resolve_outbound_caller_number(db, AGENT, None) == "+919876543210"


def test_same_country_twice_picks_the_oldest():
    db = _FakeDb(["+14155550100", "+12125550101"])
    assert li.resolve_outbound_caller_number(db, AGENT, "+13105550102") == "+14155550100"


def test_no_agent_or_no_numbers_gives_none():
    assert li.resolve_outbound_caller_number(_FakeDb([]), AGENT, "+919812345678") is None
    assert li.resolve_outbound_caller_number(_FakeDb(["+919876543210"]), None, "+919812345678") is None


class _Agent:
    def __init__(self, id_, name):
        self.id, self.name, self.deleted_at = id_, name, None


class _HeroDb:
    def __init__(self, agents):
        self.agents = agents

    def get(self, _model, key):
        return next((a for a in self.agents if a.id == key), None)

    def scalars(self, stmt):
        # the name the query filters on is its first bound parameter ("Agent.name == value")
        wanted = next(iter(stmt.compile().params.values()))
        matches = [a for a in self.agents if a.name == wanted]

        class _Result:
            def first(self_inner):
                return matches[0] if matches else None

        return _Result()


def _patch_db(monkeypatch, agents):
    db = _HeroDb(agents)
    db.close = lambda: None
    monkeypatch.setattr(pd, "SessionLocal", lambda: db)


def test_agent_for_hero_page_by_id_beats_the_old_settings(monkeypatch):
    hero, old = _Agent(uuid.uuid4(), "LIVE-Hi&HelloSales"), _Agent(uuid.uuid4(), "Hi&HelloSales Agent")
    _patch_db(monkeypatch, [hero, old])
    monkeypatch.setattr(settings, "agent_for_hero_page", str(hero.id))
    monkeypatch.setattr(settings, "demo_agent_id", str(old.id))
    assert pd._resolve_demo_agent_id() == hero.id


def test_agent_for_hero_page_unset_falls_back_to_the_old_demo_agent(monkeypatch):
    old = _Agent(uuid.uuid4(), "Hi&HelloSales Agent")
    _patch_db(monkeypatch, [old])
    monkeypatch.setattr(settings, "agent_for_hero_page", None)
    monkeypatch.setattr(settings, "demo_agent_id", str(old.id))
    assert pd._resolve_demo_agent_id() == old.id


def test_agent_for_hero_page_that_matches_nothing_falls_back(monkeypatch):
    old = _Agent(uuid.uuid4(), "Hi&HelloSales Agent")
    _patch_db(monkeypatch, [old])
    monkeypatch.setattr(settings, "agent_for_hero_page", "No Such Agent")
    monkeypatch.setattr(settings, "demo_agent_id", str(old.id))
    assert pd._resolve_demo_agent_id() == old.id
