"""Vobiz / Twilio attach_inbound: attach the number to the carrier's trunk only when it is not already there."""

import json

import httpx
import pytest

from app.config import settings
from app.services.number_providers import twilio as tw
from app.services.number_providers import vobiz as vb

NUMBER = "+918064269926"


def _install(monkeypatch, module, handler):
    """Make every httpx.AsyncClient the adapter creates talk to `handler` instead of the network."""
    real = httpx.AsyncClient

    def factory(*a, **kw):
        kw["transport"] = httpx.MockTransport(handler)
        return real(*a, **kw)

    monkeypatch.setattr(module.httpx, "AsyncClient", factory)


@pytest.mark.asyncio
async def test_vobiz_already_attached_does_nothing(monkeypatch):
    monkeypatch.setattr(settings, "vobiz_auth_id", "MA_X")
    monkeypatch.setattr(settings, "vobiz_auth_token", "t")
    monkeypatch.setattr(settings, "vobiz_trunk_group_id", "TG")
    calls = []

    def handler(req):
        calls.append(req.method)
        return httpx.Response(200, json={"items": [{"e164": NUMBER, "trunk_group_id": "other"}]})

    _install(monkeypatch, vb, handler)
    assert await vb.VobizProvider().attach_inbound(NUMBER) is None
    assert calls == ["GET"]


@pytest.mark.asyncio
async def test_vobiz_not_attached_assigns_it_to_the_trunk_group(monkeypatch):
    monkeypatch.setattr(settings, "vobiz_auth_id", "MA_X")
    monkeypatch.setattr(settings, "vobiz_auth_token", "t")
    monkeypatch.setattr(settings, "vobiz_trunk_group_id", "TG")
    posted = []

    def handler(req):
        if req.method == "GET":
            return httpx.Response(200, json={"items": [{"e164": NUMBER}]})
        posted.append((str(req.url), json.loads(req.content)))
        return httpx.Response(200, json={})

    _install(monkeypatch, vb, handler)
    assert await vb.VobizProvider().attach_inbound(NUMBER) is None
    assert posted and posted[0][1] == {"trunk_group_id": "TG"} and posted[0][0].endswith("/assign")


@pytest.mark.asyncio
async def test_vobiz_not_attached_and_no_trunk_group_setting_warns(monkeypatch):
    monkeypatch.setattr(settings, "vobiz_auth_id", "MA_X")
    monkeypatch.setattr(settings, "vobiz_auth_token", "t")
    monkeypatch.setattr(settings, "vobiz_trunk_group_id", None)
    _install(monkeypatch, vb, lambda req: httpx.Response(200, json={"items": [{"e164": NUMBER}]}))
    warning = await vb.VobizProvider().attach_inbound(NUMBER)
    assert warning and "VOBIZ_TRUNK_GROUP_ID" in warning


@pytest.mark.asyncio
async def test_twilio_already_on_the_trunk_does_nothing(monkeypatch):
    monkeypatch.setattr(settings, "twilio_account_sid", "AC1")
    monkeypatch.setattr(settings, "twilio_auth_token", "t")
    monkeypatch.setattr(settings, "twilio_sip_trunk_sid", "TK1")
    methods = []

    def handler(req):
        methods.append(req.method)
        return httpx.Response(200, json={"phone_numbers": [{"phone_number": NUMBER}]})

    _install(monkeypatch, tw, handler)
    assert await tw.TwilioProvider().attach_inbound(NUMBER) is None
    assert methods == ["GET"]


@pytest.mark.asyncio
async def test_twilio_adds_the_number_to_the_trunk(monkeypatch):
    monkeypatch.setattr(settings, "twilio_account_sid", "AC1")
    monkeypatch.setattr(settings, "twilio_auth_token", "t")
    monkeypatch.setattr(settings, "twilio_sip_trunk_sid", "TK1")
    added = []

    def handler(req):
        url = str(req.url)
        if req.method == "POST":
            added.append(req.content.decode())
            return httpx.Response(201, json={})
        if "IncomingPhoneNumbers" in url:
            return httpx.Response(200, json={"incoming_phone_numbers": [{"sid": "PN1"}]})
        return httpx.Response(200, json={"phone_numbers": []})

    _install(monkeypatch, tw, handler)
    assert await tw.TwilioProvider().attach_inbound(NUMBER) is None
    assert added == ["PhoneNumberSid=PN1"]


@pytest.mark.asyncio
async def test_twilio_without_trunk_setting_or_number_warns(monkeypatch):
    monkeypatch.setattr(settings, "twilio_account_sid", "AC1")
    monkeypatch.setattr(settings, "twilio_auth_token", "t")
    monkeypatch.setattr(settings, "twilio_sip_trunk_sid", None)
    assert "TWILIO_SIP_TRUNK_SID" in (await tw.TwilioProvider().attach_inbound(NUMBER) or "")

    monkeypatch.setattr(settings, "twilio_sip_trunk_sid", "TK1")
    _install(
        monkeypatch, tw,
        lambda req: httpx.Response(200, json={"incoming_phone_numbers": []} if "Incoming" in str(req.url) else {"phone_numbers": []}),
    )
    assert "isn't in your Twilio account" in (await tw.TwilioProvider().attach_inbound(NUMBER) or "")
