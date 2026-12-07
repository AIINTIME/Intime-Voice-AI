"""Per-call context: the values an agent prompt can read as {{context.<key>}} and that webhook Tools send to n8n.

Where the values live (all optional):
  - a saved Contact: name, phone, email, custom_fields
  - a contact-less call (Bulk Call / CSV campaign row): Call.ad_hoc_caller_name/phone + Call.ad_hoc_context
    ({"email": ..., "custom": {...}}), copied from the CSV row when the call is created.

Built-in keys: candidate_name, candidate_email, caller_number. Every key in custom_fields is also available
(e.g. caller_whatsapp_no -> {{context.caller_whatsapp_no}}); a custom field can never override a built-in.

Values come from CSV files and forms, so they are sanitised before they reach a prompt: braces and control
characters are removed (no fake {{placeholders}} or injected lines) and length is capped.
Pure functions only (no DB / LiveKit imports) so they are cheap to test.
"""

import re

from app.services import contact_pii
from typing import Any

BUILTIN_KEYS = ("candidate_name", "candidate_email", "caller_number")
KEY_RE = re.compile(r"^[a-z][a-z0-9_]{0,40}$")
MAX_FIELDS = 20
MAX_VALUE_LEN = 200

_PLACEHOLDER_RE = re.compile(r"\{\{\s*context\.([A-Za-z][A-Za-z0-9_]*)\s*\}\}")
_BAD_CHARS_RE = re.compile(r"[\x00-\x1f\x7f{}]+")


def sanitize_value(value: Any) -> str:
    """One value, safe to put inside a prompt: no braces / control characters / newlines, trimmed, capped."""
    if value is None:
        return ""
    text = _BAD_CHARS_RE.sub(" ", str(value))
    return " ".join(text.split())[:MAX_VALUE_LEN]


def normalize_key(raw: str) -> str:
    """'WhatsApp No' / 'whatsapp-no' -> 'whatsapp_no' (CSV headers are rarely already snake_case)."""
    return re.sub(r"[^a-z0-9]+", "_", str(raw).strip().lower()).strip("_")


def clean_custom_fields(raw: Any, *, strict: bool = False) -> dict[str, str]:
    """Validate/normalise a custom-fields mapping. strict=True (API input) raises ValueError on a bad key, a built-in
    name, or too many fields; strict=False (CSV columns) quietly drops what can't be used. Empty values are dropped."""
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        if strict:
            raise ValueError("custom fields must be an object of key/value pairs")
        return {}
    out: dict[str, str] = {}
    for k, v in raw.items():
        key = normalize_key(k)
        if not KEY_RE.match(key) or key in BUILTIN_KEYS:
            if strict:
                raise ValueError(
                    f"Invalid custom field name '{k}': use lowercase letters, digits and underscores, starting with a letter "
                    f"(not {', '.join(BUILTIN_KEYS)})"
                )
            continue
        value = sanitize_value(v)
        if not value:
            continue
        if len(out) >= MAX_FIELDS and key not in out:
            if strict:
                raise ValueError(f"At most {MAX_FIELDS} custom fields are allowed")
            continue
        out[key] = value
    return out


def build_call_context(*, name: str | None, phone: str | None, email: str | None, custom: Any = None) -> dict[str, str]:
    """The flat context dict for one call. Built-ins win over same-named custom fields."""
    ctx = dict(clean_custom_fields(custom))
    for key, value in (("candidate_name", name), ("candidate_email", email), ("caller_number", phone)):
        clean = sanitize_value(value)
        if clean:
            ctx[key] = clean
        else:
            ctx.pop(key, None)
    return ctx


def context_for_call(contact: Any, call: Any) -> dict[str, str]:
    """Context from a linked Contact when there is one, else from the Call's ad-hoc row data. Either argument may be None."""
    if contact is not None:
        return build_call_context(
            name=contact_pii.plain_name(contact), phone=contact_pii.plain_phone(contact),
            email=contact_pii.plain_email(contact), custom=getattr(contact, "custom_fields", None),
        )
    if call is None:
        return {}
    extra = getattr(call, "ad_hoc_context", None) or {}
    return build_call_context(
        name=getattr(call, "ad_hoc_caller_name", None), phone=getattr(call, "ad_hoc_caller_phone", None),
        email=extra.get("email"), custom=extra.get("custom"),
    )


def ad_hoc_context(email: str | None, custom: Any) -> dict | None:
    """What gets stored on ScheduledCall.context / Call.ad_hoc_context; None when there is nothing to carry."""
    clean_email = sanitize_value(email)
    fields = clean_custom_fields(custom)
    if not clean_email and not fields:
        return None
    return {"email": clean_email or None, "custom": fields}


def apply_context_placeholders(prompt: str, ctx: dict[str, str] | None) -> str:
    """Replace every {{context.<key>}} whose key has a value. Anything unknown is left as-is on purpose: the caller
    appends UNRESOLVED_TEMPLATE_GUARDRAIL so the agent skips it instead of reading raw syntax aloud."""
    if not ctx:
        return prompt
    return _PLACEHOLDER_RE.sub(lambda m: ctx.get(m.group(1).lower(), m.group(0)), prompt)


def tool_call_context(ctx: dict[str, str] | None, *, call_id: Any = None, agent_id: Any = None) -> dict:
    """The `callContext` object sent to n8n with every webhook Tool call, so a workflow gets the caller's known data
    without depending on the LLM repeating it."""
    ctx = ctx or {}
    return {
        "callId": str(call_id) if call_id else None,
        "agentId": str(agent_id) if agent_id else None,
        "candidateName": ctx.get("candidate_name"),
        "candidateEmail": ctx.get("candidate_email"),
        "callerNumber": ctx.get("caller_number"),
        "custom": {k: v for k, v in ctx.items() if k not in BUILTIN_KEYS},
    }
