"""CORS behavior for settings.cors_allow_origins (app/main.py's CORSMiddleware) — the piece the
§0 gap table and doables.md row 21 flagged as missing: proof that locking CORS down to real
origins in production actually works, not just that the default stays "*" locally.

Builds a standalone app with CORSMiddleware configured exactly like app/main.py's real call
(same allow_methods/allow_headers, no allow_credentials — this app is Bearer-token auth, not
cookie-based, so credentialed CORS is correctly never turned on), parametrized by the origins
list under test, rather than importing the real app — app.main's CORSMiddleware is added once at
import time with whatever settings.cors_allow_origins was then, so monkeypatching the setting
afterward can't change an already-constructed middleware instance.

CORSMiddleware doesn't reject a disallowed origin's request at the HTTP level (the handler still
runs, a real server-side 403 would need separate logic) — it just omits
Access-Control-Allow-Origin from the response, which is what makes a real browser refuse to let
the calling page read it. That omission is what these tests check.
"""

import os

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


def _client(allow_origins: list[str]) -> TestClient:
    app = FastAPI()
    app.add_middleware(CORSMiddleware, allow_origins=allow_origins, allow_methods=["*"], allow_headers=["*"])

    @app.get("/health")
    def health():
        return {"ok": True}

    return TestClient(app)


def test_default_wildcard_allows_any_origin():
    """settings.cors_allow_origins' own default — unchanged local-dev behavior."""
    client = _client(["*"])
    resp = client.get("/health", headers={"Origin": "https://some-random-site.example"})
    assert resp.headers.get("access-control-allow-origin") == "*"


def test_locked_down_origins_allows_a_listed_origin():
    client = _client(["https://hiandhello.ai", "https://app.hiandhello.ai"])
    resp = client.get("/health", headers={"Origin": "https://app.hiandhello.ai"})
    assert resp.headers.get("access-control-allow-origin") == "https://app.hiandhello.ai"


def test_locked_down_origins_rejects_an_unlisted_origin():
    """The real security property: once CORS_ALLOW_ORIGINS is set to real origins in production,
    a request from anywhere else gets no Access-Control-Allow-Origin header at all — a real
    browser then refuses to let the calling page read the response, even though this test client
    (not a browser) still sees the 200 body underneath."""
    client = _client(["https://hiandhello.ai", "https://app.hiandhello.ai"])
    resp = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in resp.headers


def test_locked_down_origins_rejects_a_similar_but_not_exact_origin():
    """Origin matching is exact — no implicit subdomain/scheme/port leniency. A misconfigured
    trailing slash or http-instead-of-https origin should fail closed, not silently match."""
    client = _client(["https://hiandhello.ai"])
    for origin in ("https://hiandhello.ai/", "http://hiandhello.ai", "https://evil-hiandhello.ai"):
        resp = client.get("/health", headers={"Origin": origin})
        assert "access-control-allow-origin" not in resp.headers, origin


def test_preflight_request_for_a_listed_origin_is_allowed():
    """A real browser sends an OPTIONS preflight before some requests — must also carry the
    allow-origin header, and the configured methods/headers wildcard, or those requests would be
    blocked client-side before the real GET/POST ever goes out."""
    client = _client(["https://hiandhello.ai"])
    resp = client.options(
        "/health",
        headers={
            "Origin": "https://hiandhello.ai",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp.headers.get("access-control-allow-origin") == "https://hiandhello.ai"


def test_preflight_request_for_an_unlisted_origin_is_rejected():
    client = _client(["https://hiandhello.ai"])
    resp = client.options(
        "/health",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in resp.headers


def test_real_app_cors_middleware_matches_the_configured_setting():
    """The actual app.main.app, as constructed at import time in this test process — confirms the
    real CORSMiddleware instance is bound to whatever settings.cors_allow_origins resolves to
    (the default ["*"] with no CORS_ALLOW_ORIGINS set; a real locked-down list wherever it is),
    not a stale value from before some future refactor. Only inspects the ASGI app's own
    middleware stack, never serves a request through it — no real database needed."""
    from starlette.middleware.cors import CORSMiddleware as StarletteCORSMiddleware

    from app.config import settings
    from app.main import app as real_app

    cors_middleware = next(m for m in real_app.user_middleware if m.cls is StarletteCORSMiddleware)
    assert cors_middleware.kwargs["allow_origins"] == settings.cors_allow_origins
