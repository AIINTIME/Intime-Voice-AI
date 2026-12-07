"""Tests for the native connectors (Salesforce, Microsoft 365, Google Drive, MySQL/SQL Server) and the
encrypted credential storage behind them. The external services are replaced by httpx mock transports
that assert the exact requests we send (shapes follow each vendor's documented API); the SQL write
path runs against a real SQLite file through the same code. No real network, DNS or accounts.
"""

import json
import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock

import httpx
import jwt
import pytest
import sqlalchemy as sa
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException
from sqlalchemy.dialects import mssql, mysql
from sqlalchemy.schema import CreateTable

from app.config import settings
from app.models.integration import Integration
from app.routers import integrations as router
from app.schemas.integration import IntegrationCreate, IntegrationUpdate
from app.services import integration_events as ie
from app.services import secret_box
from app.services.connectors import CONNECTORS, ConnectorError, connector_catalog, google_drive, microsoft365, salesforce
from app.services.connectors import sql as sqlmod
from app.services.connectors.base import file_name, summary_text
from app.services.webhook_security import WebhookUrlError

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


def _patch_http(monkeypatch, module, handler):
    monkeypatch.setattr(
        module, "new_client", lambda **kw: httpx.AsyncClient(transport=httpx.MockTransport(handler), timeout=5)
    )


def _envelope(**overrides):
    env = ie.build_sample_envelope()
    env["data"].update(overrides)
    return env


@pytest.fixture(autouse=True)
def _encryption_key(monkeypatch):
    monkeypatch.setattr(settings, "integrations_encryption_key", Fernet.generate_key().decode())
    monkeypatch.setattr(settings, "integrations_allow_private_urls", False)
    # create/update would otherwise resolve hosts for real
    monkeypatch.setattr(router, "validate_webhook_url", lambda url: None)


# =============================================================================== secret box


def test_secret_box_round_trips_and_is_not_plaintext():
    token = secret_box.encrypt_json({"client_secret": "s3cr3t-value"})
    assert "s3cr3t-value" not in token
    assert secret_box.decrypt_json(token) == {"client_secret": "s3cr3t-value"}
    assert secret_box.decrypt_json(None) == {}


def test_secret_box_needs_a_key(monkeypatch):
    monkeypatch.setattr(settings, "integrations_encryption_key", None)
    with pytest.raises(secret_box.SecretBoxError, match="INTEGRATIONS_ENCRYPTION_KEY"):
        secret_box.encrypt_json({"a": "b"})


def test_secret_box_reports_a_changed_key_clearly(monkeypatch):
    token = secret_box.encrypt_json({"a": "b"})
    monkeypatch.setattr(settings, "integrations_encryption_key", Fernet.generate_key().decode())
    with pytest.raises(secret_box.SecretBoxError, match="Re-enter"):
        secret_box.decrypt_json(token)


# =============================================================================== catalog


def test_catalog_lists_every_connector_with_sane_fields():
    catalog = connector_catalog()
    assert {c["kind"] for c in catalog} == {"salesforce", "microsoft365", "google_drive", "mysql", "sqlserver"}
    json.dumps(catalog)  # must be serialisable for the API
    for connector in catalog:
        names = [f["name"] for f in connector["fields"]]
        assert len(names) == len(set(names)), connector["kind"]
        for f in connector["fields"]:
            if f["secret"] and f["name"] not in ("client_id", "username"):
                assert f["type"] in ("password", "textarea"), (connector["kind"], f["name"])


# =============================================================================== Salesforce

SF_CONFIG = {"instance_url": "https://acme.my.salesforce.com", "create_lead": "yes", "default_company": "Acme", "lead_source": "Voice AI"}
SF_SECRETS = {"client_id": "KEY", "client_secret": "SECRET"}


def test_salesforce_only_accepts_salesforce_https_addresses():
    sf = CONNECTORS["salesforce"]
    sf.validate(SF_CONFIG, SF_SECRETS)
    sf.validate({**SF_CONFIG, "instance_url": "https://acme--uat.sandbox.my.salesforce.com"}, SF_SECRETS)
    for bad in ("https://evil.example.com", "http://acme.my.salesforce.com", "https://169.254.169.254", "https://salesforce.com.evil.io"):
        with pytest.raises(ValueError):
            sf.validate({**SF_CONFIG, "instance_url": bad}, SF_SECRETS)


def _sf_handler(calls, lead_records):
    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        path = req.url.path
        if path.endswith("/oauth2/token"):
            return httpx.Response(200, json={"access_token": "tok", "instance_url": "https://acme.my.salesforce.com"})
        if path.endswith("/query"):
            return httpx.Response(200, json={"records": lead_records})
        if path.endswith("/sobjects/Lead"):
            return httpx.Response(201, json={"id": "00QNEW"})
        if path.endswith("/sobjects/Task"):
            return httpx.Response(201, json={"id": "00T1"})
        return httpx.Response(404, json=[{"message": "no", "errorCode": "NOT_FOUND"}])

    return handler


@pytest.mark.asyncio
async def test_salesforce_logs_a_task_on_the_existing_lead(monkeypatch):
    calls: list[httpx.Request] = []
    _patch_http(monkeypatch, salesforce, _sf_handler(calls, [{"Id": "00QEXIST"}]))
    detail = await CONNECTORS["salesforce"].handle(SF_CONFIG, SF_SECRETS, _envelope())

    assert [c.method + " " + c.url.path.rsplit("/", 1)[-1] for c in calls] == ["POST token", "GET query", "POST Task"]
    token_form = dict(x.split("=") for x in calls[0].content.decode().split("&"))
    assert token_form["grant_type"] == "client_credentials" and token_form["client_id"] == "KEY"
    assert calls[1].headers["Authorization"] == "Bearer tok"
    task = json.loads(calls[2].content)
    assert task["WhoId"] == "00QEXIST" and task["Status"] == "Completed" and task["CallType"] == "Outbound"
    assert task["CallDurationInSeconds"] == 180 and "completed" in task["Description"]
    assert "00QEXIST" in detail


@pytest.mark.asyncio
async def test_salesforce_creates_the_lead_when_none_matches(monkeypatch):
    calls: list[httpx.Request] = []
    _patch_http(monkeypatch, salesforce, _sf_handler(calls, []))
    detail = await CONNECTORS["salesforce"].handle(SF_CONFIG, SF_SECRETS, _envelope())

    assert [c.url.path.rsplit("/", 1)[-1] for c in calls] == ["token", "query", "Lead", "Task"]
    lead = json.loads(calls[2].content)
    assert lead["LastName"] == "Sample Contact" and lead["Company"] == "Acme" and lead["Phone"] == "+910000000000"
    assert json.loads(calls[3].content)["WhoId"] == "00QNEW"
    assert "new" in detail


@pytest.mark.asyncio
async def test_salesforce_respects_create_lead_off_and_missing_contact_details(monkeypatch):
    _patch_http(monkeypatch, salesforce, _sf_handler([], []))
    with pytest.raises(ConnectorError) as no_create:
        await CONNECTORS["salesforce"].handle({**SF_CONFIG, "create_lead": "no"}, SF_SECRETS, _envelope())
    assert not no_create.value.retryable

    nobody = _envelope(contact=None)
    nobody["data"]["call"]["callerPhone"] = None
    with pytest.raises(ConnectorError, match="phone number or email"):
        await CONNECTORS["salesforce"].handle(SF_CONFIG, SF_SECRETS, nobody)


@pytest.mark.asyncio
async def test_salesforce_escapes_quotes_in_the_lookup(monkeypatch):
    calls: list[httpx.Request] = []
    _patch_http(monkeypatch, salesforce, _sf_handler(calls, [{"Id": "00Q"}]))
    env = _envelope()
    env["data"]["contact"]["phone"] = "+91' OR Name != '"
    await CONNECTORS["salesforce"].handle(SF_CONFIG, SF_SECRETS, env)
    soql = dict(calls[1].url.params)["q"]
    assert "\\'" in soql and "' OR Name" not in soql.replace("\\'", "")


@pytest.mark.asyncio
async def test_salesforce_failure_classification(monkeypatch):
    def server_error(req):
        if req.url.path.endswith("/token"):
            return httpx.Response(200, json={"access_token": "t"})
        return httpx.Response(503, text="down")

    _patch_http(monkeypatch, salesforce, server_error)
    with pytest.raises(ConnectorError) as e:
        await CONNECTORS["salesforce"].handle(SF_CONFIG, SF_SECRETS, _envelope())
    assert e.value.retryable

    _patch_http(monkeypatch, salesforce, lambda req: httpx.Response(400, json={"error": "invalid_client", "error_description": "bad creds"}))
    with pytest.raises(ConnectorError, match="bad creds") as e:
        await CONNECTORS["salesforce"].handle(SF_CONFIG, SF_SECRETS, _envelope())
    assert not e.value.retryable


# =============================================================================== Microsoft 365

MS_CONFIG = {
    "tenant_id": "11111111-2222-3333-4444-555555555555", "mailbox": "ops@acme.com", "send_email": "yes",
    "email_to": "sales@acme.com, boss@acme.com", "save_to_onedrive": "yes", "onedrive_folder": "Omnibound Calls",
}
MS_SECRETS = {"client_id": "app-id", "client_secret": "app-secret"}


def test_microsoft_validation():
    ms = CONNECTORS["microsoft365"]
    ms.validate(MS_CONFIG, MS_SECRETS)
    with pytest.raises(ValueError, match="at least one action"):
        ms.validate({**MS_CONFIG, "send_email": "no", "save_to_onedrive": "no"}, MS_SECRETS)
    with pytest.raises(ValueError, match="email address"):
        ms.validate({**MS_CONFIG, "email_to": ""}, MS_SECRETS)
    with pytest.raises(ValueError, match="valid email"):
        ms.validate({**MS_CONFIG, "email_to": "not-an-email"}, MS_SECRETS)
    with pytest.raises(ValueError, match="tenant"):
        ms.validate({**MS_CONFIG, "tenant_id": "../../evil"}, MS_SECRETS)


@pytest.mark.asyncio
async def test_microsoft_sends_the_email_and_saves_to_onedrive(monkeypatch):
    calls: list[httpx.Request] = []

    def handler(req):
        calls.append(req)
        if "oauth2/v2.0/token" in req.url.path:
            return httpx.Response(200, json={"access_token": "graph-token"})
        if req.url.path.endswith("/sendMail"):
            return httpx.Response(202)
        return httpx.Response(201, json={"id": "item"})

    _patch_http(monkeypatch, microsoft365, handler)
    detail = await CONNECTORS["microsoft365"].handle(MS_CONFIG, MS_SECRETS, _envelope())

    assert calls[0].url.host == "login.microsoftonline.com" and MS_CONFIG["tenant_id"] in calls[0].url.path
    assert b"graph.microsoft.com%2F.default" in calls[0].content or b"graph.microsoft.com/.default" in calls[0].content
    mail = calls[1]
    assert mail.url.host == "graph.microsoft.com" and mail.url.path == "/v1.0/users/ops@acme.com/sendMail"
    assert mail.headers["Authorization"] == "Bearer graph-token"
    message = json.loads(mail.content)["message"]
    assert [r["emailAddress"]["address"] for r in message["toRecipients"]] == ["sales@acme.com", "boss@acme.com"]
    assert "Disposition: completed" in message["body"]["content"]
    upload = calls[2]
    assert upload.method == "PUT" and "/drive/root:/Omnibound%20Calls/call-" in str(upload.url) and str(upload.url).endswith(":/content")
    assert json.loads(upload.content)["type"] == "call.ended"
    assert detail == "emailed and saved to OneDrive"


@pytest.mark.asyncio
async def test_microsoft_throttling_is_retryable(monkeypatch):
    def handler(req):
        if "oauth2" in req.url.path:
            return httpx.Response(200, json={"access_token": "t"})
        return httpx.Response(429, json={"error": {"message": "slow down"}})

    _patch_http(monkeypatch, microsoft365, handler)
    with pytest.raises(ConnectorError) as e:
        await CONNECTORS["microsoft365"].handle(MS_CONFIG, MS_SECRETS, _envelope())
    assert e.value.retryable and "slow down" in e.value.message


# =============================================================================== Google Drive


def _service_account_json():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    public = key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    blob = json.dumps({"type": "service_account", "client_email": "bot@proj.iam.gserviceaccount.com", "private_key": pem,
                       "token_uri": "https://evil.example/steal"})
    return blob, public


GD_CONFIG = {"folder_id": "1AbCdEfGhIjKlMnOp"}


def test_google_validation():
    blob, _ = _service_account_json()
    gd = CONNECTORS["google_drive"]
    gd.validate(GD_CONFIG, {"service_account_json": blob})
    with pytest.raises(ValueError, match="(?i)service account key"):
        gd.validate(GD_CONFIG, {"service_account_json": "{not json"})
    with pytest.raises(ValueError, match="client_email"):
        gd.validate(GD_CONFIG, {"service_account_json": json.dumps({"hello": 1})})
    with pytest.raises(ValueError, match="Folder ID"):
        gd.validate({"folder_id": "x/../y"}, {"service_account_json": blob})


@pytest.mark.asyncio
async def test_google_uploads_into_the_folder_with_a_valid_signed_login(monkeypatch):
    blob, public = _service_account_json()
    calls: list[httpx.Request] = []

    def handler(req):
        calls.append(req)
        if req.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "g-token"})
        return httpx.Response(200, json={"id": "file123"})

    _patch_http(monkeypatch, google_drive, handler)
    detail = await CONNECTORS["google_drive"].handle(GD_CONFIG, {"service_account_json": blob}, _envelope())

    assert [c.url.host for c in calls] == ["oauth2.googleapis.com", "www.googleapis.com"]  # the key's own token_uri is ignored
    assertion = dict(x.split("=", 1) for x in calls[0].content.decode().split("&"))["assertion"]
    claims = jwt.decode(assertion, public, algorithms=["RS256"], audience="https://oauth2.googleapis.com/token")
    assert claims["iss"] == "bot@proj.iam.gserviceaccount.com" and claims["scope"].endswith("/auth/drive.file")
    upload = calls[1]
    assert upload.headers["Authorization"] == "Bearer g-token"
    assert upload.headers["Content-Type"].startswith("multipart/related; boundary=")
    body = upload.content.decode()
    assert '"parents": ["1AbCdEfGhIjKlMnOp"]' in body and '"type": "call.ended"' in body
    assert "file123" in detail


@pytest.mark.asyncio
async def test_google_test_rejects_a_non_folder(monkeypatch):
    blob, _ = _service_account_json()

    def handler(req):
        if req.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "t"})
        return httpx.Response(200, json={"id": "x", "name": "report.pdf", "mimeType": "application/pdf"})

    _patch_http(monkeypatch, google_drive, handler)
    with pytest.raises(ConnectorError, match="isn't a folder"):
        await CONNECTORS["google_drive"].test(GD_CONFIG, {"service_account_json": blob})


# =============================================================================== SQL


def test_table_names_are_validated_identifiers():
    assert sqlmod.parse_table_name(None) == (None, "omnibound_calls")
    assert sqlmod.parse_table_name("dbo.calls_log") == ("dbo", "calls_log")
    for bad in ("calls; DROP TABLE users", "a.b.c", "my-table", "1abc", "x" * 65, "ta ble"):
        with pytest.raises(ValueError):
            sqlmod.parse_table_name(bad)


def test_ddl_uses_unlimited_text_types_per_database():
    table = sqlmod.build_table(None, "omnibound_calls")
    my = str(CreateTable(table).compile(dialect=mysql.dialect()))
    ms = str(CreateTable(table).compile(dialect=mssql.dialect()))
    assert "LONGTEXT" in my and "DATETIME" in my
    assert "NVARCHAR(max)" in ms and "DATETIME2" in ms and "NTEXT" not in ms
    assert "PRIMARY KEY (event_id)" in my and "PRIMARY KEY (event_id)" in ms


def test_sql_validation():
    for kind in ("mysql", "sqlserver"):
        c = CONNECTORS[kind]
        ok = {"host": "db.example.com", "database": "crm", "table": "calls"}
        secrets = {"username": "u", "password": "p"}
        c.validate(ok, secrets)
        with pytest.raises(ValueError, match="Host"):
            c.validate({**ok, "host": "db.example.com; rm -rf /"}, secrets)
        with pytest.raises(ValueError, match="Port"):
            c.validate({**ok, "port": "70000"}, secrets)
        with pytest.raises(ValueError, match="Table"):
            c.validate({**ok, "table": "a-b"}, secrets)


def test_ssl_and_timeouts_are_passed_to_each_driver():
    my = CONNECTORS["mysql"]._connect_args({"ssl": "yes"})
    assert my["connect_timeout"] == 10 and my["ssl"] is not None
    assert "ssl" not in CONNECTORS["mysql"]._connect_args({"ssl": "no"})
    assert CONNECTORS["sqlserver"]._connect_args({"ssl": "yes"})["encryption"] == "require"
    assert "encryption" not in CONNECTORS["sqlserver"]._connect_args({"ssl": "no"})


class _SqliteConnector(sqlmod.SqlConnector):
    """Runs the real insert/idempotency code against SQLite instead of a MySQL/SQL Server server."""

    kind, label, description, fields = "sqlite_test", "SQLite", "", ()
    drivername, default_port = "sqlite", 0

    def __init__(self, path):
        self._path = path

    def _connect_args(self, config):
        return {}

    def _engine(self, config, secrets):
        return sa.create_engine(f"sqlite:///{self._path}", poolclass=sa.pool.NullPool)


def _rows(path):
    engine = sa.create_engine(f"sqlite:///{path}")
    with engine.connect() as conn:
        return [dict(r._mapping) for r in conn.execute(sa.text("SELECT * FROM omnibound_calls ORDER BY event_id"))]


def test_sql_inserts_a_row_per_event_and_is_idempotent(tmp_path):
    connector = _SqliteConnector(tmp_path / "t.db")
    env = _envelope()
    row = sqlmod.build_row(env)
    cfg = {"table": "omnibound_calls", "create_table": "yes"}

    assert connector._insert_sync(cfg, {}, row) == "Row inserted"
    assert connector._insert_sync(cfg, {}, row) == "Already stored (duplicate event ignored)"  # a retry changes nothing

    stored = _rows(tmp_path / "t.db")
    assert len(stored) == 1
    r = stored[0]
    assert r["event_id"] == env["id"] and r["event_type"] == "call.ended" and r["disposition"] == "completed"
    assert r["caller_phone"] == "+910000000000" and r["duration_sec"] == 180 and r["agent_name"] == "Sample Agent"
    assert json.loads(r["extracted_data"]) == {"interested": "yes"}
    assert r["transcript"] is None  # not in the envelope (integration didn't opt in)


def test_sql_stores_the_transcript_only_when_present(tmp_path):
    connector = _SqliteConnector(tmp_path / "t.db")
    env = _envelope(transcript=[{"role": "user", "content": "नमस्ते"}])
    connector._insert_sync({"create_table": "yes"}, {}, sqlmod.build_row(env))
    assert json.loads(_rows(tmp_path / "t.db")[0]["transcript"]) == [{"role": "user", "content": "नमस्ते"}]


def test_sql_without_the_table_fails_with_a_clear_error(tmp_path):
    connector = _SqliteConnector(tmp_path / "t.db")
    with pytest.raises(ConnectorError, match="no such table"):
        connector._insert_sync({"create_table": "no"}, {}, sqlmod.build_row(_envelope()))


def test_database_error_classification():
    op = sa.exc.OperationalError
    assert sqlmod.to_connector_error(op("s", {}, Exception("Can't connect to MySQL server (timed out)"))).retryable
    assert not sqlmod.to_connector_error(op("s", {}, Exception("Access denied for user 'x'"))).retryable
    assert not sqlmod.to_connector_error(op("s", {}, Exception("Login failed for user 'x'"))).retryable
    assert not sqlmod.to_connector_error(sa.exc.ProgrammingError("s", {}, Exception("Table 'x' doesn't exist"))).retryable


@pytest.mark.asyncio
async def test_sql_refuses_private_database_hosts(monkeypatch):
    def refuse(host, port, *, what="host"):
        raise WebhookUrlError(f"That {what} points at a private or internal address")

    monkeypatch.setattr(sqlmod, "validate_public_host", refuse)
    with pytest.raises(ConnectorError, match="private"):
        await CONNECTORS["mysql"].handle({"host": "10.0.0.5", "database": "d"}, {"username": "u", "password": "p"}, _envelope())


# =============================================================================== shared helpers


def test_summary_and_file_name_helpers():
    env = _envelope(transcript=[{"role": "agent", "content": "Hello"}], previousDisposition="completed")
    text = summary_text(env)
    assert "Disposition: completed" in text and "agent: Hello" in text and "Previous disposition: completed" in text
    assert text.startswith("[TEST]")  # sample events are labelled so nobody mistakes them for real calls
    name = file_name(env)
    assert name.startswith("call-00000000-call_ended-") and name.endswith(".json")


# =============================================================================== dispatcher


@pytest.mark.asyncio
async def test_run_connector_maps_outcomes_onto_the_retry_machinery(monkeypatch):
    class Fake:
        kind = "fake"

        def __init__(self, behaviour):
            self.behaviour = behaviour

        async def handle(self, config, secrets, envelope):
            if isinstance(self.behaviour, Exception):
                raise self.behaviour
            return self.behaviour

    enc = secret_box.encrypt_json({"k": "v"})

    async def run(behaviour):
        monkeypatch.setitem(CONNECTORS, "fake", Fake(behaviour))
        return await ie.run_connector(kind="fake", config={}, secrets_enc=enc, envelope=_envelope())

    ok = await run("Row inserted")
    assert (ok.ok, ok.body) == (True, "Row inserted")
    assert ie.decide_after_attempt(1, ok)[0] == "success"

    transient = await run(ConnectorError("timeout talking to Salesforce", retryable=True))
    assert not transient.ok and ie.decide_after_attempt(1, transient) == ("pending", ie.timedelta(seconds=60))

    permanent = await run(ConnectorError("Invalid credentials"))
    assert ie.decide_after_attempt(1, permanent) == ("failed", None)

    crashed = await run(KeyError("surprise"))
    assert not crashed.retryable and "KeyError" in crashed.error

    unknown = await ie.run_connector(kind="nope", config={}, secrets_enc=None, envelope=_envelope())
    assert "Unknown connector" in unknown.error

    monkeypatch.setattr(settings, "integrations_encryption_key", Fernet.generate_key().decode())  # key changed
    unreadable = await ie.run_connector(kind="fake", config={}, secrets_enc=enc, envelope=_envelope())
    assert "Re-enter" in unreadable.error and not unreadable.retryable


# =============================================================================== API


def _db_with(integration=None):
    db = MagicMock()
    db.get.return_value = integration
    db.refresh.side_effect = lambda obj: [
        setattr(obj, k, v)
        for k, v in dict(
            id=obj.id or uuid.uuid4(),
            created_at=obj.created_at or datetime.now(timezone.utc),
            updated_at=obj.updated_at or datetime.now(timezone.utc),
        ).items()
    ]
    return db


def test_create_connector_encrypts_credentials_and_never_returns_them():
    payload = IntegrationCreate(
        name="CRM", kind="salesforce",
        config={"instance_url": "https://acme.my.salesforce.com"},
        secrets={"client_id": "KEY-123", "client_secret": "TOP-SECRET-456"},
    )
    db = _db_with()
    out = router.create_integration(payload, db=db)

    saved: Integration = db.add.call_args[0][0]
    assert saved.kind == "salesforce" and saved.url == "Salesforce · acme.my.salesforce.com"
    assert "TOP-SECRET-456" not in saved.secrets_enc and "KEY-123" not in saved.secrets_enc
    assert secret_box.decrypt_json(saved.secrets_enc) == {"client_id": "KEY-123", "client_secret": "TOP-SECRET-456"}
    assert saved.signing_secret is None  # connectors aren't webhooks: nothing to sign
    dumped = out.model_dump_json()
    assert "TOP-SECRET-456" not in dumped and "KEY-123" not in dumped
    assert out.secret_fields_set == ["client_id", "client_secret"]
    assert out.config["create_lead"] == "yes"  # defaults applied


def test_create_connector_validates_and_reports_missing_pieces(monkeypatch):
    with pytest.raises(HTTPException) as e:
        router.create_integration(IntegrationCreate(name="x", kind="salesforce", config={"instance_url": "https://evil.com"},
                                                    secrets={"client_id": "a", "client_secret": "b"}), db=_db_with())
    assert e.value.status_code == 422

    with pytest.raises(HTTPException) as e:
        router.create_integration(IntegrationCreate(name="x", kind="salesforce", config={"instance_url": "https://a.my.salesforce.com"}), db=_db_with())
    assert e.value.status_code == 422 and "required" in e.value.detail

    with pytest.raises(HTTPException) as e:
        router.create_integration(IntegrationCreate(name="x", kind="not-a-thing"), db=_db_with())
    assert e.value.status_code == 422

    monkeypatch.setattr(settings, "integrations_encryption_key", None)
    with pytest.raises(HTTPException) as e:
        router.create_integration(IntegrationCreate(name="x", kind="salesforce", config={"instance_url": "https://a.my.salesforce.com"},
                                                    secrets={"client_id": "a", "client_secret": "b"}), db=_db_with())
    assert e.value.status_code == 400 and "INTEGRATIONS_ENCRYPTION_KEY" in e.value.detail


def test_webhook_still_requires_a_url():
    with pytest.raises(HTTPException) as e:
        router.create_integration(IntegrationCreate(name="x", kind="webhook", url="  "), db=_db_with())
    assert e.value.status_code == 422


def _saved_connector():
    integ = MagicMock(spec=Integration)
    now = datetime.now(timezone.utc)
    for k, v in dict(
        id=uuid.uuid4(), name="CRM", kind="salesforce", url="Salesforce · acme.my.salesforce.com", headers=[],
        config={"instance_url": "https://acme.my.salesforce.com", "create_lead": "yes", "default_company": "Acme", "lead_source": "Voice AI"},
        secrets_enc=secret_box.encrypt_json({"client_id": "KEY", "client_secret": "OLD-SECRET"}),
        agent_ids=[], enabled=True, events=list(ie.EVENT_TYPES), include_transcript=False, include_recording=False,
        signing_secret=None, created_at=now, updated_at=now,
    ).items():
        setattr(integ, k, v)
    return integ


def test_editing_a_connector_keeps_saved_secrets_when_left_blank():
    integ = _saved_connector()
    db = _db_with(integ)
    router.update_integration(
        integ.id, IntegrationUpdate(config={"create_lead": "no"}, secrets={"client_secret": "", "client_id": ""}), db=db
    )
    assert integ.config["create_lead"] == "no" and integ.config["instance_url"].startswith("https://acme")
    assert secret_box.decrypt_json(integ.secrets_enc) == {"client_id": "KEY", "client_secret": "OLD-SECRET"}

    router.update_integration(integ.id, IntegrationUpdate(secrets={"client_secret": "NEW-SECRET"}), db=db)
    assert secret_box.decrypt_json(integ.secrets_enc) == {"client_id": "KEY", "client_secret": "NEW-SECRET"}


@pytest.mark.asyncio
async def test_testing_a_connector_reports_the_result_or_the_reason(monkeypatch):
    integ = _saved_connector()
    db = _db_with(integ)

    async def ok(self, config, secrets):
        assert secrets["client_secret"] == "OLD-SECRET"  # decrypted for the call
        return "Connected to acme.my.salesforce.com"

    monkeypatch.setattr(salesforce.SalesforceConnector, "test", ok)
    res = await router.test_integration(integ.id, db=db)
    assert res.ok and res.body == "Connected to acme.my.salesforce.com"

    async def bad(self, config, secrets):
        raise ConnectorError("Salesforce login: HTTP 400 invalid_client")

    monkeypatch.setattr(salesforce.SalesforceConnector, "test", bad)
    res = await router.test_integration(integ.id, db=db)
    assert not res.ok and "invalid_client" in res.error


def test_connector_kinds_endpoint_returns_the_catalog():
    assert {k["kind"] for k in router.list_connector_kinds()["kinds"]} == set(CONNECTORS)
