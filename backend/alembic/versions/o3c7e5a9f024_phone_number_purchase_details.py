"""phone_numbers: carrier reference, purchase price and purchase timestamp

A number bought through "Buy Phone Numbers" (app/routers/phone_numbers.py::purchase_phone_number) is already saved with
`provider` (which carrier), but the carrier's own reference/SID for that number and what it cost were discarded once the
purchase call returned, and `created_at` does not distinguish a bought number from one added by hand. Adds, all
nullable (every existing row predates this column and was either added by hand or has no reliable purchase record):

  phone_numbers
    provider_ref            the carrier's own id for this number (Twilio sid, Telnyx number_order id, AVOXI
                             reference_id). Vobiz's purchase call returns none, so this stays NULL for a Vobiz number.
    purchased_at            when it was bought through "Buy Phone Numbers". NULL for a number added by hand.
    purchase_monthly_fee    the price shown in the search result the admin bought from, sent back by the client at
                             purchase time (not re-fetched from the carrier, which does not return a price on every
                             purchase call - see app/services/number_providers/*.py::search()). Informational only.
    purchase_currency       the 3-letter currency code that goes with purchase_monthly_fee.

Additive only. No existing row changes.

Revision ID: o3c7e5a9f024
Revises: n2b6d4f8a913
Create Date: 2026-12-17

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'o3c7e5a9f024'
down_revision: Union[str, None] = 'n2b6d4f8a913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('phone_numbers', sa.Column('provider_ref', sa.String(), nullable=True))
    op.add_column('phone_numbers', sa.Column('purchased_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('phone_numbers', sa.Column('purchase_monthly_fee', sa.Numeric(10, 2), nullable=True))
    op.add_column('phone_numbers', sa.Column('purchase_currency', sa.String(length=3), nullable=True))


def downgrade() -> None:
    op.drop_column('phone_numbers', 'purchase_currency')
    op.drop_column('phone_numbers', 'purchase_monthly_fee')
    op.drop_column('phone_numbers', 'purchased_at')
    op.drop_column('phone_numbers', 'provider_ref')
