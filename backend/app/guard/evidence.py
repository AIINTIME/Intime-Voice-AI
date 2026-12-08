"""What the agent may say as a fact. Only two things count, and only for this call:

1. Knowledge base chunks retrieved THIS turn (every number in them).
2. Structured fields of our own tools' results (a JSON body, only under keys named in settings, such as price or
   available). Free text, notes and comments never count, because a CRM note is data and anyone can type in it.

The caller's own words are never evidence. Nothing here reads them.
"""

from __future__ import annotations

import json
from decimal import Decimal
from typing import Any, Iterable

from app.guard.numbers import extract_numbers


def _numbers_in(value: Any) -> set[Decimal]:
    """Every number inside a value that sits under a trusted key (a number, a string with numbers, or a nested list/dict)."""
    out: set[Decimal] = set()
    if isinstance(value, bool) or value is None:
        return out
    if isinstance(value, (int, float)):
        out.add(Decimal(str(value)))
    elif isinstance(value, str):
        out.update(n.value for n in extract_numbers(value) if n.value is not None)
    elif isinstance(value, dict):
        for item in value.values():
            out |= _numbers_in(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            out |= _numbers_in(item)
    return out


class Evidence:
    def __init__(self, trusted_keys: Iterable[str] = ()) -> None:
        self._trusted = frozenset(k.strip().casefold() for k in trusted_keys if k and k.strip())
        self._kb: set[Decimal] = set()
        self._tool: set[Decimal] = set()
        self._trusted_text: set[Decimal] = set()

    def begin_turn(self) -> None:
        """A new caller turn: last turn's knowledge base chunks no longer count. Tool results stay for the whole call."""
        self._kb = set()

    def add_kb_chunks(self, chunks: Iterable[str]) -> None:
        for chunk in chunks or ():
            self._kb.update(n.value for n in extract_numbers(chunk or "") if n.value is not None)

    def add_tool_result(self, body: str) -> None:
        try:
            data = json.loads(body)
        except (TypeError, ValueError):
            return  # plain text is not structured, so it is not evidence
        self._walk(data)

    def _walk(self, node: Any) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if str(key).casefold() in self._trusted:
                    self._tool |= _numbers_in(value)
                else:
                    self._walk(value)
        elif isinstance(node, (list, tuple)):
            for item in node:
                self._walk(item)

    def add_trusted_text(self, text: str) -> None:
        """Optional: numbers the operator put in the agent's own prompt (off unless settings allow it)."""
        self._trusted_text.update(n.value for n in extract_numbers(text or "") if n.value is not None)

    def supports(self, value: Decimal) -> bool:
        return value in self._kb or value in self._tool or value in self._trusted_text
