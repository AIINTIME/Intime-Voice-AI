"""Fills the `pages` and `sub_pages` tables from the code catalogue (app/models/catalogue.py).

In a real database the migration does this (alembic/versions/c5f1a7d93e28_*.py). This helper is for databases that are
built straight from the models, such as the in-memory databases of the tests. It only adds rows that are missing, with the
same fixed ids the migration uses, so running it twice is harmless."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.access import Page, SubPage
from app.models.catalogue import CATALOGUE, page_id, sub_page_id


def seed_catalogue(db: Session) -> None:
    have_pages = set(db.scalars(select(Page.key)))
    have_subs = set(db.scalars(select(SubPage.key)))
    for page_order, page in enumerate(CATALOGUE):
        if page.key not in have_pages:
            db.add(Page(id=page_id(page.key), key=page.key, name=page.name, sort_order=page_order, admin_only=page.admin_only))
    db.flush()
    for page in CATALOGUE:
        for sub_order, sub in enumerate(page.sub_pages):
            if sub.key not in have_subs:
                db.add(
                    SubPage(
                        id=sub_page_id(sub.key),
                        page_id=page_id(page.key),
                        key=sub.key,
                        name=sub.name,
                        sort_order=sub_order,
                        admin_only=sub.admin_only or page.admin_only,
                        server_enforced=sub.server_enforced,
                    )
                )
    db.flush()
