"""Read/write helpers for the key/value `developer_settings` table (MCP token hash, enabled tool groups)."""

from sqlalchemy.orm import Session

from app.models.developer_setting import DeveloperSetting


def get_setting(db: Session, key: str, default=None):
    row = db.get(DeveloperSetting, key)
    return row.value if row is not None else default


def set_setting(db: Session, key: str, value) -> None:
    """Upserts and commits."""
    row = db.get(DeveloperSetting, key)
    if row is None:
        db.add(DeveloperSetting(key=key, value=value))
    else:
        row.value = value
    db.commit()
