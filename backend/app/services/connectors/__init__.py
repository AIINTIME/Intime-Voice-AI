"""Native connectors that consume the Integration event queue (see app/services/integration_events.py).

Adding one: write a Connector subclass and list it in CONNECTORS — the API, the delivery loop and the
Integrations form (which is rendered from each connector's `fields`) pick it up automatically.
"""

from app.services.connectors.base import Connector, ConnectorError, FieldSpec
from app.services.connectors.google_drive import GoogleDriveConnector
from app.services.connectors.microsoft365 import Microsoft365Connector
from app.services.connectors.salesforce import SalesforceConnector
from app.services.connectors.sql import MySqlConnector, SqlServerConnector

CONNECTORS: dict[str, Connector] = {
    c.kind: c
    for c in (
        SalesforceConnector(),
        Microsoft365Connector(),
        GoogleDriveConnector(),
        MySqlConnector(),
        SqlServerConnector(),
    )
}


def get_connector(kind: str) -> Connector | None:
    return CONNECTORS.get(kind)


def connector_catalog() -> list[dict]:
    """What the Integrations form renders from: every connector and its fields."""
    return [
        {
            "kind": c.kind,
            "label": c.label,
            "description": c.description,
            "fields": [
                {
                    "name": f.name,
                    "label": f.label,
                    "type": f.type,
                    "required": f.required,
                    "secret": f.secret,
                    "placeholder": f.placeholder,
                    "hint": f.hint,
                    "options": [{"value": v, "label": l} for v, l in f.options],
                    "default": f.default,
                }
                for f in c.fields
            ],
        }
        for c in CONNECTORS.values()
    ]


__all__ = ["CONNECTORS", "Connector", "ConnectorError", "FieldSpec", "connector_catalog", "get_connector"]
