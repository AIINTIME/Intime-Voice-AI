"""Thin Contact-specific wrappers around app/services/pii_crypto.py. Every real call site that
needs a Contact's actual name/phone/email — to dial, to show in a response, to put in a webhook
payload, to copy onto a ScheduledCall/CampaignContact row — should go through these three
functions instead of reading contact.name/phone/email directly, so the pii_encrypted check never
gets forgotten at a new call site."""

from app.models.contact import Contact
from app.services import pii_crypto


def plain_phone(contact: Contact) -> str:
    return pii_crypto.decrypt_if_needed(contact.tenant_id, contact.phone, contact.pii_encrypted)


def plain_name(contact: Contact) -> str:
    return pii_crypto.decrypt_if_needed(contact.tenant_id, contact.name, contact.pii_encrypted)


def plain_email(contact: Contact) -> str | None:
    return pii_crypto.decrypt_if_needed(contact.tenant_id, contact.email, contact.pii_encrypted)
