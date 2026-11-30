"""The "search and test" for the dial gateway: no code path reaches the phone carrier without the gateway.

This test READS the source code (no database, no network). It fails when:
  * someone adds a new place that dials a customer (a new caller of place_call / place_call_sync) without it being listed
    here, so adding a dial path is always a deliberate decision that someone reviews,
  * a dial point stops passing the gateway's ticket to the carrier code,
  * a dial point stops asking the gateway (dial_gateway.authorize) at all,
  * anything other than the gateway builds a ticket, or uses the test-only unchecked ticket,
  * the carrier is called anywhere other than the two functions in services/livekit_dispatch.py that are meant to.

The one deliberate exception is the warm transfer (livekit_dispatch.dial_transfer_participant): it dials a colleague's
number set by the customer into a live call, not a caller. [TO CONFIRM with Sourin]"""

import ast
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"

# Every file that may dial a customer through the carrier. Add a path here ONLY after it passes the dial gateway.
DIAL_POINTS = {
    "routers/outbound.py",  # UI/API outbound endpoint (also the public demo call)
    "routers/scheduled_calls.py",  # "call now" via dial_or_queue (schedule calls, bulk CSV, public API v1)
    "services/scheduler.py",  # the poller that dials queued scheduled calls
    "services/campaign_runner.py",  # campaigns
}
CARRIER_FILE = "services/livekit_dispatch.py"
CARRIER_FUNCTIONS = {"place_call", "dial_transfer_participant"}
GATEWAY_FILE = "services/dial_gateway.py"
DIAL_NAMES = {"place_call", "place_call_sync"}


def _files():
    for path in sorted(APP.rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        yield path.relative_to(APP).as_posix(), path


class _Visitor(ast.NodeVisitor):
    def __init__(self):
        self.stack: list[str] = []
        self.dial_calls: list[ast.Call] = []
        self.name_dial_calls: list[ast.Call] = []
        self.carrier_calls: list[tuple[str, int]] = []
        self.ticket_builds: list[int] = []
        self.unchecked_uses: list[int] = []

    def visit_FunctionDef(self, node):
        self.stack.append(node.name)
        self.generic_visit(node)
        self.stack.pop()

    visit_AsyncFunctionDef = visit_FunctionDef

    def visit_Call(self, node):
        f = node.func
        if isinstance(f, ast.Attribute):
            if f.attr in DIAL_NAMES and isinstance(f.value, ast.Name) and f.value.id == "livekit_dispatch":
                self.dial_calls.append(node)
            if f.attr == "create_sip_participant":
                self.carrier_calls.append((self.stack[-1] if self.stack else "<module>", node.lineno))
            if f.attr == "unchecked":
                self.unchecked_uses.append(node.lineno)
        elif isinstance(f, ast.Name):
            if f.id in DIAL_NAMES:
                self.name_dial_calls.append(node)
            if f.id == "DialTicket":
                self.ticket_builds.append(node.lineno)
        self.generic_visit(node)


def _scan():
    out = {}
    for rel, path in _files():
        visitor = _Visitor()
        visitor.visit(ast.parse(path.read_text(encoding="utf-8-sig")))
        out[rel] = (visitor, path.read_text(encoding="utf-8-sig"))
    return out


SCAN = _scan()


def test_only_the_listed_files_dial_a_customer():
    found = {rel for rel, (v, _) in SCAN.items() if v.dial_calls}
    assert found == DIAL_POINTS, (
        f"Dial points changed. New: {sorted(found - DIAL_POINTS)}. Gone: {sorted(DIAL_POINTS - found)}. "
        "A new way to dial must pass app/services/dial_gateway.py: call authorize() and pass the ticket."
    )


def test_every_dial_passes_the_gateway_ticket_to_the_carrier():
    for rel in DIAL_POINTS:
        visitor, _ = SCAN[rel]
        assert visitor.dial_calls, rel
        for call in visitor.dial_calls:
            assert any(k.arg == "ticket" for k in call.keywords), f"{rel}:{call.lineno} dials without ticket="


def test_every_dial_point_asks_the_gateway_first():
    for rel in DIAL_POINTS:
        _, text = SCAN[rel]
        assert "dial_gateway.authorize(" in text, f"{rel} never calls dial_gateway.authorize()"


def test_nobody_calls_the_carrier_functions_by_bare_name():
    bare = {rel: [c.lineno for c in v.name_dial_calls] for rel, (v, _) in SCAN.items() if v.name_dial_calls}
    allowed = {CARRIER_FILE}  # place_call_sync calls place_call inside the carrier module
    assert {k for k in bare} <= allowed, f"Dialled by bare name outside the carrier module: {bare}"


def test_the_carrier_is_only_reached_from_the_two_intended_functions():
    for rel, (visitor, _) in SCAN.items():
        if rel == CARRIER_FILE:
            assert visitor.carrier_calls, "the carrier module no longer calls create_sip_participant?"
            for func, line in visitor.carrier_calls:
                assert func in CARRIER_FUNCTIONS, f"{rel}:{line} reaches the carrier from {func}()"
        else:
            assert not visitor.carrier_calls, f"{rel} reaches the carrier directly: {visitor.carrier_calls}"


def test_only_the_gateway_builds_tickets_and_app_code_never_uses_the_unchecked_one():
    for rel, (visitor, _) in SCAN.items():
        if rel != GATEWAY_FILE:
            assert not visitor.ticket_builds, f"{rel} builds a DialTicket itself: lines {visitor.ticket_builds}"
        assert not visitor.unchecked_uses, f"{rel} uses DialTicket.unchecked(), which is for tests only"


def test_the_carrier_module_demands_the_ticket():
    text = SCAN[CARRIER_FILE][1]
    assert "dial_gateway.require_ticket(ticket, to)" in text
    tree = ast.parse(text)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in DIAL_NAMES:
            kwonly = {a.arg for a in node.args.kwonlyargs}
            assert "ticket" in kwonly, f"{node.name}() must take a required keyword-only ticket"
            index = [a.arg for a in node.args.kwonlyargs].index("ticket")
            assert node.args.kw_defaults[index] is None, f"{node.name}(): ticket must have no default"
