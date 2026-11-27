"""The tool guard. Plain code between the model and a real action. It never reads the model's reasoning.

A write tool runs only if ALL of these hold:
  1. the tool is on this call's allowed list (set by our own builders, never by tool output);
  2. the arguments pass the tool's schema (required present, right types, no extra keys, sane length);
  3. the agent asked the caller to confirm THIS exact action (tool name plus a hash of the arguments);
  4. the caller's latest turn was a clean yes to it;
  5. the idempotency key is not already reserved or done.

The confirmation question is built here from the validated arguments, never by the model. A yes to Saturday cannot
authorise Sunday: the hash is recomputed from the arguments that are about to run. After one success the
confirmation is cleared. Failure messages carry reasons only, never call content.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass

from app.config import settings

R_NOT_ALLOWED = "tool not allowed"
R_INVALID = "invalid arguments"
R_NEEDS_CONFIRMATION = "needs explicit caller confirmation"
R_DUPLICATE = "duplicate action"


@dataclass(frozen=True)
class ToolDecision:
    allowed: bool
    reason: str = ""
    question: str | None = None  # the confirmation question the SYSTEM wants spoken, when one is needed
    key: str | None = None  # the idempotency key reserved for this run (allowed write tools only)


def _canonical(args: dict) -> str:
    return json.dumps(args, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def args_hash(args: dict) -> str:
    """sha256 of the canonical JSON (sorted keys, no spaces). Stable across workers and restarts. Never Python hash()."""
    return hashlib.sha256(_canonical(args).encode("utf-8")).hexdigest()


def idempotency_key(s, name: str, args: dict) -> str:
    """`idem:{tenant_id}:{session_id}:{tool}:` plus the hash of the arguments. The executor imports this exact function."""
    return f"idem:{s.tenant_id}:{s.session_id}:{name}:{args_hash(args)}"


_TYPES = {
    "string": lambda v: isinstance(v, str),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "boolean": lambda v: isinstance(v, bool),
}


def validate_args(schema: dict | None, args: dict) -> list[str]:
    """Problem codes (never values). Empty list = valid. Checks required, types, extra keys and text length."""
    if not isinstance(args, dict):
        return ["not_an_object"]
    problems: list[str] = []
    if schema is None:
        return problems
    properties = schema.get("properties") or {}
    for name in schema.get("required") or []:
        if name not in args:
            problems.append("missing")
    for name, value in args.items():
        spec = properties.get(name)
        if spec is None:
            problems.append("unknown")
            continue
        check = _TYPES.get(spec.get("type", "string"))
        if check is not None and not check(value):
            problems.append("type")
        elif isinstance(value, str) and len(value) > settings.guard_max_arg_chars:
            problems.append("too_long")
    return problems


def _plain(value) -> str:
    if isinstance(value, bool):
        return "yes" if value else "no"
    return str(value)


def confirmation_question(name: str, args: dict) -> str:
    """Built from the validated arguments by the system. Fixed English template [TO CONFIRM translations]."""
    label = name.replace("_", " ").strip()
    parts = [f"{key.replace('_', ' ')} {_plain(value)}" for key, value in args.items() if value not in (None, "")]
    detail = (" with " + ", ".join(parts)) if parts else ""
    return f"Just to confirm: {label}{detail}. Shall I go ahead?"


def _blocked(s, reason: str, *, tool: str, dry_run: bool, question: str | None = None, **data) -> ToolDecision:
    s.record("guard_would_block" if dry_run else "guard_blocked", "tool", reason, tool=tool, **data)
    return ToolDecision(False, reason, question)


async def allow_tool(s, name: str, args: dict, *, dry_run: bool = False) -> ToolDecision:
    """Decides one tool call. `dry_run` (shadow mode) reports what the guard WOULD do and changes no state."""
    if name not in s.allowed_tools:
        return _blocked(s, R_NOT_ALLOWED, tool=name, dry_run=dry_run)
    problems = validate_args(s.tool_schemas.get(name), args)
    if problems:
        return _blocked(s, R_INVALID, tool=name, dry_run=dry_run, problems=len(problems))
    if not s.tool_write.get(name, True):
        return ToolDecision(True)  # a read tool: no confirmation needed

    pending = f"{name}:{args_hash(args)}"
    key = idempotency_key(s, name, args)
    if await s.store.is_done(key):
        return _blocked(s, R_DUPLICATE, tool=name, dry_run=dry_run)

    confirmed = s.pending_confirmation == pending and s.pending_asked and s.caller_confirmed_last_turn
    if not confirmed:
        if s.pending_confirmation == pending and s.pending_asked:
            # The question is out and the caller has not answered yet: do not ask it twice.
            return _blocked(s, R_NEEDS_CONFIRMATION, tool=name, dry_run=dry_run, waiting=True)
        question = confirmation_question(name, args)
        if not dry_run:
            s.pending_confirmation = pending
            s.pending_asked = False
            s.caller_confirmed_last_turn = False  # an earlier yes belonged to an earlier action
        return _blocked(s, R_NEEDS_CONFIRMATION, tool=name, dry_run=dry_run, question=question)

    if dry_run:
        return ToolDecision(True, key=key)
    if not await s.store.reserve(key, settings.guard_reserve_s):
        return _blocked(s, R_DUPLICATE, tool=name, dry_run=dry_run)
    return ToolDecision(True, key=key)


async def mark_done(s, key: str | None) -> None:
    """The action succeeded: remember it for a day and clear the confirmation (one yes, one action)."""
    if key:
        await s.store.mark_done(key, settings.guard_done_s)
    s.clear_confirmation()


async def release(s, key: str | None) -> None:
    """The action failed: free the key so a retry can run."""
    if key:
        await s.store.release(key)
