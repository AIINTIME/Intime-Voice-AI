"""The one place that sends an email (app/services/email_service.py) — Mailtrap's Sending API,
mocked here; no real network call. Covers: not-configured is a safe no-op, a successful send,
Mailtrap/network errors are swallowed (never raised), and the two templates build a usable link."""

from unittest.mock import MagicMock

import pytest

from app.config import settings
from app.services import email_service


@pytest.fixture(autouse=True)
def _configured(monkeypatch):
    monkeypatch.setattr(settings, "mailtrap_api_token", "test-token")
    monkeypatch.setattr(settings, "mailtrap_host", "send.api.mailtrap.io")
    monkeypatch.setattr(settings, "mail_from_email", "no-reply@example.com")
    monkeypatch.setattr(settings, "mail_from_name", "Hi & Hello")
    monkeypatch.setattr(settings, "frontend_base_url", "https://app.example.com")


def test_not_configured_is_a_safe_no_op(monkeypatch):
    monkeypatch.setattr(settings, "mailtrap_api_token", None)
    client = MagicMock()
    monkeypatch.setattr(email_service.httpx, "Client", lambda **kw: client)
    assert email_service.send_email(to_email="a@x.com", subject="hi", html="<p>hi</p>", text="hi") is False
    client.post.assert_not_called()


def test_send_email_posts_to_mailtrap_with_the_right_shape(monkeypatch):
    posted = {}

    class _FakeClient:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def post(self, url, json, headers):
            posted["url"] = url
            posted["json"] = json
            posted["headers"] = headers
            resp = MagicMock()
            resp.raise_for_status.return_value = None
            return resp

    monkeypatch.setattr(email_service.httpx, "Client", lambda **kw: _FakeClient())

    ok = email_service.send_email(to_email="a@x.com", to_name="A", subject="Hi", html="<p>hi</p>", text="hi", category="test")

    assert ok is True
    assert posted["url"] == "https://send.api.mailtrap.io/api/send"
    assert posted["headers"]["Authorization"] == "Bearer test-token"
    assert posted["json"]["to"] == [{"email": "a@x.com", "name": "A"}]
    assert posted["json"]["from"] == {"email": "no-reply@example.com", "name": "Hi & Hello"}
    assert posted["json"]["category"] == "test"


def test_send_email_failure_is_logged_not_raised(monkeypatch):
    import httpx as real_httpx

    class _FailingClient:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def post(self, *a, **k):
            raise real_httpx.ConnectError("boom")

    monkeypatch.setattr(email_service.httpx, "Client", lambda **kw: _FailingClient())
    assert email_service.send_email(to_email="a@x.com", subject="hi", html="<p>hi</p>", text="hi") is False


def test_password_reset_email_links_to_the_configured_frontend_with_the_token(monkeypatch):
    captured = {}
    monkeypatch.setattr(email_service, "send_email", lambda **kw: captured.update(kw) or True)
    email_service.send_password_reset_email(to_email="a@x.com", to_name="A", token="tok123")
    assert "https://app.example.com/reset-password?token=tok123" in captured["html"]
    assert "tok123" in captured["text"]


def test_new_account_email_links_to_login_and_names_the_tenant(monkeypatch):
    captured = {}
    monkeypatch.setattr(email_service, "send_email", lambda **kw: captured.update(kw) or True)
    email_service.send_new_account_email(to_email="a@x.com", to_name="A", tenant_name="Acme Corp")
    assert "Acme Corp" in captured["subject"]
    assert "https://app.example.com/login" in captured["html"]


def test_admin_welcome_email_names_the_company_and_carries_no_password_or_login_link(monkeypatch):
    captured = {}
    monkeypatch.setattr(email_service, "send_email", lambda **kw: captured.update(kw) or True)
    email_service.send_admin_welcome_email(to_email="a@x.com", to_name="A", company_name="Acme Corp")
    assert "Acme Corp" in captured["subject"] and "Acme Corp" in captured["html"]
    assert "<a href" not in captured["html"]  # deliberately no link of any kind — the password arrives separately
