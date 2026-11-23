"""Names a language-model API will accept for a webhook Tool and its parameters.

Agent Studio let a Tool be saved as "Send WhatsApp Invite" with a parameter "WhatsApp No". LLM APIs (OpenAI, Anthropic,
Google) reject a tool whose name is not letters, digits, underscore or hyphen (max 64), and a bad parameter name is
rejected too. That is an *unrecoverable* error: every turn fails and the agent says nothing. These pure helpers
(1) normalise names when a Tool is saved and (2) sanitise old rows at call time so existing Tools keep working.
"""

import re
from typing import Any

MAX_TOOL_NAME = 64
SAVED_TOOL_NAME_MAX = 50  # the Tool form's own limit
MAX_PARAM_NAME = 64
VALID_TYPES = ("string", "number", "boolean")

_TOOL_BAD = re.compile(r"[^a-z0-9_-]+")
_PARAM_BAD = re.compile(r"[^A-Za-z0-9_]+")
_RESERVED_NAMES = {"get_current_time"}  # built-in tools every agent has
_RESERVED_PREFIXES = ("transfer_to_",)  # one built-in tool per Call Transfer


def _clean_tool(raw: Any) -> str:
    text = _TOOL_BAD.sub("_", str(raw or "").strip().lower())
    return re.sub(r"_+", "_", text).strip("_-")


def normalize_tool_name_for_save(raw: Any) -> str:
    """'Send WhatsApp Invite' -> 'send_whatsapp_invite'. Raises ValueError when nothing usable is left."""
    name = _clean_tool(raw)[:SAVED_TOOL_NAME_MAX].strip("_-")
    if not name:
        raise ValueError("The tool name needs at least one letter or number.")
    if name[0].isdigit():
        name = f"tool_{name}"[:SAVED_TOOL_NAME_MAX]
    return name


def normalize_param_name_for_save(raw: Any) -> str:
    """'WhatsApp No' -> 'WhatsApp_No' (case is kept: a workflow may expect it). Raises ValueError when empty."""
    name = re.sub(r"_+", "_", _PARAM_BAD.sub("_", str(raw or "").strip())).strip("_")[:MAX_PARAM_NAME]
    if not name:
        raise ValueError("A parameter name needs at least one letter or number.")
    return name


def tool_name(raw: Any, used: set[str] | None = None) -> str:
    """The name the model sees for a Tool: valid, at most 64 characters, unique among `used` (which is updated) and never
    equal to a built-in tool's name."""
    base = _clean_tool(raw) or "tool"
    if base[0].isdigit():
        base = f"tool_{base}"
    if base in _RESERVED_NAMES or base.startswith(_RESERVED_PREFIXES):
        base = f"custom_{base}"
    base = base[:MAX_TOOL_NAME].rstrip("_-") or "tool"
    name, n = base, 1
    taken = used if used is not None else set()
    while name in taken:
        n += 1
        suffix = f"_{n}"
        name = f"{base[: MAX_TOOL_NAME - len(suffix)]}{suffix}"
    taken.add(name)
    return name


def sanitize_parameters(parameters: list[dict] | None) -> tuple[dict, dict[str, str]]:
    """(JSON schema for the model, {name the model uses: name the user defined}). Unnamed parameters are dropped, names
    are made valid and unique, the type is one of string/number/boolean, `required` only lists properties that exist."""
    properties: dict[str, dict] = {}
    required: list[str] = []
    originals: dict[str, str] = {}
    for p in parameters or []:
        original = str(p.get("name") or "")
        if not original.strip():
            continue
        try:
            base = normalize_param_name_for_save(original)
        except ValueError:
            continue
        name, n = base, 1
        while name in properties:
            n += 1
            name = f"{base[: MAX_PARAM_NAME - len(str(n)) - 1]}_{n}"
        ptype = p.get("type")
        properties[name] = {
            "type": ptype if ptype in VALID_TYPES else "string",
            "description": str(p.get("description") or ""),
        }
        originals[name] = original
        if p.get("required", True):
            required.append(name)
    return {"type": "object", "properties": properties, "required": required}, originals
