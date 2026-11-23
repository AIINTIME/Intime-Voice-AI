"""MySQL and Microsoft SQL Server — writes one row per event into a table in the customer's database.

The table has a fixed, documented layout (see build_table) so no SQL is ever built from user text:
the table name is validated to a plain identifier and quoted by SQLAlchemy, and every value is a bound
parameter. `event_id` is the primary key, so re-sending an event (a retry after a lost response)
can't create a duplicate row. With "Create the table" on, the connector runs CREATE TABLE IF NOT
EXISTS itself, with types valid for the target database.

The database must be reachable from this server over the public internet (typically by allowing this
server's IP in the database firewall); private/internal addresses are refused unless the dev flag is on.
"""

import asyncio
import json
import re
import ssl

import sqlalchemy as sa
from sqlalchemy.dialects import mssql, mysql
from sqlalchemy.engine import URL
from sqlalchemy.pool import NullPool

from app.services.connectors.base import Connector, ConnectorError, FieldSpec, parse_dt
from app.services.webhook_security import WebhookUrlError, validate_public_host

_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
_HOST = re.compile(r"^[A-Za-z0-9._\-]{1,253}$")
_AUTH_FAILURES = ("access denied", "login failed", "authentication", "unknown database", "cannot open database")


def parse_table_name(raw: str | None) -> tuple[str | None, str]:
    """`table` or `schema.table`; each part a plain identifier. Raises ValueError otherwise."""
    parts = str(raw or "omnibound_calls").strip().split(".")
    if len(parts) > 2 or not all(_IDENT.match(p) for p in parts):
        raise ValueError("Table name must be letters, digits and underscores (optionally schema.table)")
    return (parts[0], parts[1]) if len(parts) == 2 else (None, parts[0])


def build_table(schema: str | None, name: str) -> sa.Table:
    # MySQL TEXT would cap at 64 KB (a transcript can exceed that) and SQL Server's NTEXT is
    # deprecated, so each gets its unlimited-length type: LONGTEXT / NVARCHAR(max).
    long_text = sa.UnicodeText().with_variant(mysql.LONGTEXT(), "mysql").with_variant(mssql.NVARCHAR(None), "mssql")
    timestamp = sa.DateTime().with_variant(mssql.DATETIME2(), "mssql")
    return sa.Table(
        name,
        sa.MetaData(),
        sa.Column("event_id", sa.String(64), primary_key=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("received_at", timestamp, nullable=False),
        sa.Column("call_id", sa.String(64)),
        sa.Column("direction", sa.String(16)),
        sa.Column("disposition", sa.String(64)),
        sa.Column("agent_name", sa.String(255)),
        sa.Column("caller_name", sa.String(255)),
        sa.Column("caller_phone", sa.String(64)),
        sa.Column("started_at", timestamp),
        sa.Column("ended_at", timestamp),
        sa.Column("duration_sec", sa.Integer),
        sa.Column("extracted_data", long_text),
        sa.Column("evaluation", long_text),
        sa.Column("transcript", long_text),
        schema=schema,
    )


def build_row(envelope: dict) -> dict:
    data = envelope.get("data", {})
    call = data.get("call", {})
    agent = data.get("agent") or {}
    contact = data.get("contact") or {}

    def as_json(value):
        return None if value is None else json.dumps(value, ensure_ascii=False)

    return {
        "event_id": envelope["id"],
        "event_type": envelope["type"],
        "received_at": parse_dt(envelope.get("createdAt")),
        "call_id": call.get("id"),
        "direction": call.get("direction"),
        "disposition": call.get("disposition"),
        "agent_name": agent.get("name"),
        "caller_name": contact.get("name") or call.get("callerName"),
        "caller_phone": contact.get("phone") or call.get("callerPhone"),
        "started_at": parse_dt(call.get("startedAt")),
        "ended_at": parse_dt(call.get("endedAt")),
        "duration_sec": call.get("durationSec"),
        "extracted_data": as_json(data.get("extractedData")),
        "evaluation": as_json(data.get("evaluation")),
        "transcript": as_json(data["transcript"]) if "transcript" in data else None,
    }


def to_connector_error(e: Exception) -> ConnectorError:
    """Connectivity problems are worth retrying; bad credentials, a missing table or a type error
    won't fix themselves."""
    detail = str(getattr(e, "orig", None) or e).replace("\n", " ")[:300]
    transient = isinstance(e, (sa.exc.OperationalError, sa.exc.InterfaceError, sa.exc.TimeoutError)) and not any(
        marker in detail.lower() for marker in _AUTH_FAILURES
    )
    return ConnectorError(f"Database: {detail}", retryable=transient)


class SqlConnector(Connector):
    drivername: str
    default_port: int

    def _connect_args(self, config: dict) -> dict:
        raise NotImplementedError

    def validate(self, config: dict, secrets: dict) -> None:
        super().validate(config, secrets)
        if not _HOST.match(str(config["host"]).strip()):
            raise ValueError("Host must be a host name or IP address")
        try:
            port = int(config.get("port") or self.default_port)
        except (TypeError, ValueError) as e:
            raise ValueError("Port must be a number") from e
        if not 1 <= port <= 65535:
            raise ValueError("Port must be between 1 and 65535")
        parse_table_name(config.get("table"))

    def display_url(self, config: dict) -> str:
        return f"{self.label} · {config.get('host', '?')}/{config.get('database', '?')}"

    def _port(self, config: dict) -> int:
        return int(config.get("port") or self.default_port)

    def _engine(self, config: dict, secrets: dict) -> sa.Engine:
        url = URL.create(
            self.drivername,
            username=secrets["username"],
            password=secrets["password"],
            host=str(config["host"]).strip(),
            port=self._port(config),
            database=str(config["database"]).strip(),
        )
        # NullPool: a delivery opens and closes its own connection — volume is low, and it keeps a
        # pool per integration from lingering against someone else's database.
        return sa.create_engine(url, connect_args=self._connect_args(config), poolclass=NullPool)

    def _table(self, config: dict) -> sa.Table:
        return build_table(*parse_table_name(config.get("table")))

    async def _check_host(self, config: dict) -> None:
        try:
            await asyncio.to_thread(validate_public_host, str(config["host"]).strip(), self._port(config), what="database host")
        except WebhookUrlError as e:
            raise ConnectorError(str(e)) from e

    def _test_sync(self, config: dict, secrets: dict) -> str:
        engine = self._engine(config, secrets)
        try:
            with engine.begin() as conn:
                conn.execute(sa.text("SELECT 1"))
                if config.get("create_table", "yes") == "yes":
                    self._table(config).metadata.create_all(conn, checkfirst=True)
                    return f"Connected to {config['database']}; table {config.get('table') or 'omnibound_calls'} is ready"
                self._table(config).select().limit(0)  # builds only; existence is checked by the first insert
                return f"Connected to {config['database']}"
        except sa.exc.SQLAlchemyError as e:
            raise to_connector_error(e) from e
        finally:
            engine.dispose()

    def _insert_sync(self, config: dict, secrets: dict, row: dict) -> str:
        engine = self._engine(config, secrets)
        table = self._table(config)
        try:
            with engine.begin() as conn:
                if config.get("create_table", "yes") == "yes":
                    table.metadata.create_all(conn, checkfirst=True)
            try:
                with engine.begin() as conn:
                    conn.execute(table.insert().values(**row))
                return "Row inserted"
            except sa.exc.IntegrityError as e:
                # The primary key is the event id: a row that's already there means this event was
                # stored before (a retry after a lost response) — success, not an error.
                with engine.connect() as conn:
                    exists = conn.execute(sa.select(sa.literal(1)).select_from(table).where(table.c.event_id == row["event_id"])).first()
                if exists:
                    return "Already stored (duplicate event ignored)"
                raise to_connector_error(e) from e
        except sa.exc.SQLAlchemyError as e:
            raise to_connector_error(e) from e
        finally:
            engine.dispose()

    async def test(self, config: dict, secrets: dict) -> str:
        await self._check_host(config)
        return await asyncio.to_thread(self._test_sync, config, secrets)

    async def handle(self, config: dict, secrets: dict, envelope: dict) -> str:
        await self._check_host(config)
        return await asyncio.to_thread(self._insert_sync, config, secrets, build_row(envelope))


_COMMON_FIELDS = (
    FieldSpec("host", "Host", required=True, placeholder="db.yourcompany.com"),
    FieldSpec("database", "Database name", required=True),
    FieldSpec("username", "Username", required=True, secret=True),
    FieldSpec("password", "Password", type="password", required=True, secret=True),
    FieldSpec("table", "Table", default="omnibound_calls", hint="One row is written per event. Letters, digits, underscores."),
    FieldSpec("create_table", "Create the table if missing", type="select", default="yes", options=(("yes", "Yes"), ("no", "No — it already exists"))),
    FieldSpec("ssl", "Encrypt the connection (SSL/TLS)", type="select", default="yes", options=(("yes", "Yes"), ("no", "No"))),
)


class MySqlConnector(SqlConnector):
    kind = "mysql"
    label = "MySQL"
    description = "Writes one row per call event into a MySQL table (created for you if you like)."
    drivername = "mysql+pymysql"
    default_port = 3306
    fields = (_COMMON_FIELDS[0], FieldSpec("port", "Port", type="number", default="3306")) + _COMMON_FIELDS[1:]

    def _connect_args(self, config: dict) -> dict:
        args: dict = {"connect_timeout": 10, "read_timeout": 20, "write_timeout": 20}
        if config.get("ssl", "yes") == "yes":
            args["ssl"] = ssl.create_default_context()
        return args


class SqlServerConnector(SqlConnector):
    kind = "sqlserver"
    label = "Microsoft SQL Server"
    description = "Writes one row per call event into a SQL Server table (created for you if you like)."
    drivername = "mssql+pymssql"
    default_port = 1433
    fields = (_COMMON_FIELDS[0], FieldSpec("port", "Port", type="number", default="1433")) + _COMMON_FIELDS[1:]

    def _connect_args(self, config: dict) -> dict:
        args: dict = {"login_timeout": 10, "timeout": 20}
        if config.get("ssl", "yes") == "yes":
            args["encryption"] = "require"
        return args
