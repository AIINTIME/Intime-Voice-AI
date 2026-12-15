"""Customer call data must not be uploaded to LiveKit Cloud (DPDP).

The LiveKit Agents SDK can upload a call's audio, transcript, traces and logs to LiveKit Cloud. When `session.start(...)` is
called without `record=`, the SDK follows a switch in the LiveKit Cloud project ("agent observability"), which our code cannot
see. So every start passes `record=False`. This test reads the source and fails if a start loses it, and checks the SDK
really turns everything off for `record=False` (so an SDK upgrade that changes this is caught). No network."""

import ast
from pathlib import Path

LIVEKIT_DIR = Path(__file__).resolve().parents[1] / "app" / "livekit"


def _session_starts():
    """Every `<something>.start(...)` call on an agent session in app/livekit: (file, line, has record=False)."""
    found = []
    for path in sorted(LIVEKIT_DIR.rglob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8-sig"))
        for node in ast.walk(tree):
            if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "start"):
                continue
            owner = node.func.value
            if not (isinstance(owner, ast.Name) and owner.id == "session"):
                continue
            ok = any(
                k.arg == "record" and isinstance(k.value, ast.Constant) and k.value.value is False for k in node.keywords
            )
            found.append((path.name, node.lineno, ok))
    return found


def test_the_worker_starts_its_session_in_the_places_we_know():
    starts = _session_starts()
    assert starts, "no session.start(...) found: did the worker change? update this test on purpose"
    assert {name for name, _, _ in starts} == {"worker.py"}


def test_every_session_start_passes_record_false():
    bad = [(name, line) for name, line, ok in _session_starts() if not ok]
    assert not bad, (
        f"session.start(...) without record=False at {bad}: without it LiveKit Cloud may store the call's audio and transcript"
    )


def test_the_sdk_turns_every_kind_of_cloud_upload_off_for_record_false():
    from livekit.agents.types import recording_enabled
    from livekit.agents.voice.agent_session import _resolve_recording_options

    options = _resolve_recording_options(False)
    assert options["audio"] is False and options["transcript"] is False
    assert options["traces"] is False and options["logs"] is False
    assert recording_enabled(options) is False
