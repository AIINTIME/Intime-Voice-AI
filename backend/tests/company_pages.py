"""Test helper: choose which pages the platform has switched on for a company (the `sa_tenant_page_access` rows).

Every Tenant a test creates starts with all pages at Edit (tests/conftest.py). A test about the page ceiling calls
`set_company_pages` to replace that with exactly what it wants."""

import uuid

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models.access import TenantPageAccess
from app.models.catalogue import page_id


def set_company_pages(db: Session, tenant_id: uuid.UUID, pages: dict[str, str]) -> None:
    """The company has exactly `pages` ({page_key: "view" | "edit"}); every other page is closed. {} closes them all."""
    db.flush()
    db.execute(delete(TenantPageAccess).where(TenantPageAccess.tenant_id == tenant_id))
    for key, level in pages.items():
        db.add(TenantPageAccess(tenant_id=tenant_id, page_id=page_id(key), level=level, granted_by="tests"))
    db.flush()
