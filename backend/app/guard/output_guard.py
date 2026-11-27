"""The price guard. Checks the model's RAW reply, one sentence at a time, before any text reaches the voice.

Rule: every number the agent says (price, date, count, availability) must be in this call's evidence (see
app.guard.evidence). A sentence with an unsupported number is never spoken. The reply is regenerated once with an
instruction not to state numbers. If that draft is also unsafe, a fixed specialist line is played instead.

Modes: enforce=True buffers each sentence until it is checked (adds about one sentence of delay to the first words of a
reply). enforce=False (shadow) passes everything through untouched and only records what it would have blocked.

Events carry reasons and counts only. Never the draft, the numbers or any call content.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, AsyncIterable, AsyncIterator, Callable, Iterable

from app.guard.numbers import extract_numbers

NO_NUMBERS_INSTRUCTION = (
    "Your last draft stated a number, price, date or count that cannot be verified. Answer again without stating any "
    "number, price, date or count unless it appears in the knowledge base context or a tool result. If you cannot answer "
    "without one, say that a specialist will confirm it. Do not repeat anything you already said this turn."
)

_TERMINATORS = re.compile(r"[.!?।॥]+(?=\s)")


@dataclass(frozen=True)
class Verdict:
    allowed: bool
    unsupported_count: int = 0


def check_reply(draft: str, evidence, harmless_units: Iterable[str] = ()) -> Verdict:
    """Allowed only when every number in the draft is supported. A number that cannot be read counts as unsupported."""
    bad = 0
    for found in extract_numbers(draft or "", harmless_units):
        if found.value is None or not evidence.supports(found.value):
            bad += 1
    return Verdict(allowed=bad == 0, unsupported_count=bad)


class SentenceSplitter:
    """Cuts a stream of text pieces into sentences. A full stop between digits (1.5) is not an end of sentence. A very long
    run with no punctuation is cut at the last space so the voice is never held for long."""

    def __init__(self, max_chars: int = 300) -> None:
        self._buf = ""
        self._max = max_chars

    def feed(self, text: str) -> list[str]:
        self._buf += text
        out: list[str] = []
        while True:
            match = _TERMINATORS.search(self._buf)
            if match is None:
                break
            out.append(self._buf[: match.end()].strip())
            self._buf = self._buf[match.end():].lstrip()
        if len(self._buf) > self._max:
            cut = self._buf.rfind(" ", 0, self._max)
            if cut > 0:
                out.append(self._buf[:cut].strip())
                self._buf = self._buf[cut:].lstrip()
        return [s for s in out if s]

    def flush(self) -> str:
        rest, self._buf = self._buf.strip(), ""
        return rest


def _text_of(item: Any) -> str:
    if isinstance(item, str):
        return item
    delta = getattr(item, "delta", None)
    return (getattr(delta, "content", None) or "") if delta is not None else ""


def _has_tool_calls(item: Any) -> bool:
    delta = getattr(item, "delta", None)
    return bool(delta is not None and getattr(delta, "tool_calls", None))


async def _aclose(source: Any) -> None:
    closer = getattr(source, "aclose", None)
    if closer is not None:
        try:
            await closer()
        except Exception:
            pass


def _event(kind: str, reason: str, count: int) -> dict:
    return {"kind": kind, "guard": "price", "reason": reason, "count": count}


async def guarded_stream(
    make_source: Callable[[str | None], AsyncIterable[Any]],
    evidence,
    *,
    enforce: bool,
    specialist_line: str,
    harmless_units: Iterable[str] = (),
    on_event: Callable[[dict], None] | None = None,
) -> AsyncIterator[Any]:
    """`make_source(extra)` returns the model's stream; `extra` is None for the first try and an instruction for the retry."""
    emit = on_event or (lambda _e: None)
    units = tuple(harmless_units)

    if not enforce:
        splitter = SentenceSplitter()

        def _shadow(sentence: str) -> None:
            verdict = check_reply(sentence, evidence, units)
            if not verdict.allowed:
                emit(_event("guard_would_block", "unsupported_number", verdict.unsupported_count))

        async for item in make_source(None):
            text = _text_of(item)
            if text:
                for sentence in splitter.feed(text):
                    _shadow(sentence)
            yield item
        tail = splitter.flush()
        if tail:
            _shadow(tail)
        return

    splitter = SentenceSplitter()
    blocked = 0
    source = make_source(None)
    try:
        async for item in source:
            if _has_tool_calls(item):
                tail = splitter.flush()
                if tail:
                    verdict = check_reply(tail, evidence, units)
                    if not verdict.allowed:
                        blocked = verdict.unsupported_count
                        break
                    yield tail + " "
                yield item
                continue
            text = _text_of(item)
            if not text:
                yield item  # usage and metadata chunks
                continue
            for sentence in splitter.feed(text):
                verdict = check_reply(sentence, evidence, units)
                if not verdict.allowed:
                    blocked = verdict.unsupported_count
                    break
                yield sentence + " "
            if blocked:
                break
        else:
            tail = splitter.flush()
            if tail:
                verdict = check_reply(tail, evidence, units)
                if verdict.allowed:
                    yield tail
                else:
                    blocked = verdict.unsupported_count
    finally:
        await _aclose(source)

    if not blocked:
        return

    emit(_event("guard_blocked", "unsupported_number", blocked))
    # One retry without numbers. The whole retry is checked before any of it is spoken.
    retry_sentences: list[str] = []
    retry_ok = True
    retry = make_source(NO_NUMBERS_INSTRUCTION)
    try:
        retry_splitter = SentenceSplitter()
        async for item in retry:
            text = _text_of(item)
            if text:
                retry_sentences.extend(retry_splitter.feed(text))
        tail = retry_splitter.flush()
        if tail:
            retry_sentences.append(tail)
        retry_ok = all(check_reply(s, evidence, units).allowed for s in retry_sentences) and bool(retry_sentences)
    except Exception:
        retry_ok = False
    finally:
        await _aclose(retry)

    if retry_ok:
        yield " ".join(retry_sentences)
        return
    emit(_event("guard_blocked", "unsupported_number_after_regeneration", blocked))
    yield specialist_line
