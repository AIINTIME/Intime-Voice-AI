"""The name shown for a contact on rows of history (calls, scheduled calls) once it may be gone.

Unlike an agent, an empty contact_id on a Call/ScheduledCall is ambiguous by itself: it is the normal state of a
genuine contact-less row (Bulk Call from CSV, never saved as a Contact — ad_hoc_caller_name/_phone carry its real
name/number instead), and it is also what a permanently-deleted contact's row looks like once
app/services/contact_purge.py has nulled the link. The two are told apart by the ad-hoc fields themselves: a genuine
ad-hoc row always has ad_hoc_caller_phone set (every call site that writes it does so exactly when contact_id is
None at creation time — app/routers/scheduled_calls.py, app/services/campaign_runner.py,
app/services/scheduler.py); a row that once had a real Contact never does."""

DELETED_CONTACT = "Deleted contact"


def contact_label(contact, plain_name: str | None, ad_hoc_name: str | None, ad_hoc_phone: str | None) -> str | None:
    """`contact` is the live Contact row, or None; `plain_name` is contact_pii.plain_name(contact) already resolved
    by the caller (it needs the ciphertext check that module owns). Mirrors app/services/agent_label.py's shape."""
    if contact is not None:
        return plain_name
    if ad_hoc_phone or ad_hoc_name:
        return ad_hoc_name
    return DELETED_CONTACT
