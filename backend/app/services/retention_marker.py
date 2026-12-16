"""The text the retention job leaves behind when it cleans a call (app/services/call_retention.py).

After a company's data retention days pass, `calls.transcript` and, for a recording held in OUR bucket, `calls.recording_url` hold this
text instead of the real value, for example `deleted_under30days_rule`. The number is the company's retention days at the moment the
call was cleaned. It is never rewritten afterwards.

Every place that reads those two columns goes through the helpers here, so the text is never mistaken for a conversation (a list of
turns) or for an S3 object key. This module imports nothing from the app: routers, services and the job can all use it.
"""

from __future__ import annotations

PREFIX = "deleted_under"
SUFFIX = "days_rule"


def marker(days: int) -> str:
    """`deleted_under30days_rule` for 30 days."""
    return f"{PREFIX}{int(days)}{SUFFIX}"


def is_marker(value: object) -> bool:
    """True for text the retention job wrote (any number of days)."""
    return isinstance(value, str) and value.startswith(PREFIX) and value.endswith(SUFFIX)


def visible(value):
    """What a screen or an API may show for a JSON column of a call (transcript, extracted_data, evaluation_result, session_events):
    the stored value, except that the retention text becomes None. Everything else is passed through unchanged, so a call with an empty
    column behaves as before. `lead_reason` is plain text and may be shown as it is."""
    return None if is_marker(value) else value


visible_transcript = visible


def has_recording(recording_url: str | None) -> bool:
    """True only when `recording_url` is a real object key, not empty and not the retention text."""
    return bool(recording_url) and not is_marker(recording_url)


def note_for(transcript: object, recording_url: str | None) -> str | None:
    """The retention text found on a call (transcript first, then recording), for the screen to explain why there is nothing to show."""
    if is_marker(transcript):
        return str(transcript)
    if is_marker(recording_url):
        return str(recording_url)
    return None
