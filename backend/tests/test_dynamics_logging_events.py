"""H17: the log helper lets numbers and short labels through and blocks sentences and numbers-as-strings."""

from __future__ import annotations

import logging

from app.dynamics.logging_events import log_event


def _line(caplog, **fields):
    caplog.clear()
    with caplog.at_level(logging.INFO, logger="livekit_dynamics"):
        log_event("LIVEKIT_DYNAMICS_TEST", **fields)
    return caplog.records[-1].getMessage()


def test_numbers_bools_and_short_labels_pass(caplog):
    line = _line(caplog, n=3, ms=12.5, ok=True, language="hindi", agent="agent-1", call="3f2a9c1e-77aa-4b4d-9c0e-1a2b3c4d5e6f")
    assert "n=3" in line and "ms=12.5" in line and "ok=true" in line and "language=hindi" in line and "agent=agent-1" in line


def test_a_sentence_becomes_a_question_mark(caplog):
    line = _line(caplog, text="mera naam Ravi Kumar hai")
    assert "Ravi" not in line and "text=?" in line


def test_digit_only_strings_become_a_question_mark(caplog):
    line = _line(caplog, phone="9876543210", otp="123456", short="42")
    assert "9876543210" not in line and "123456" not in line and "phone=? otp=? short=?" in line


def test_odd_values_become_a_question_mark_and_never_raise(caplog):
    line = _line(caplog, a=None, b=object(), c="x" * 200, d="hello world", e="has,comma")
    assert line.count("?") == 5


def test_a_single_bare_word_passes_so_callers_must_never_pass_caller_words(caplog):
    # documented limit: the filter cannot tell a first name from a label
    assert "who=Ravi" in _line(caplog, who="Ravi")
