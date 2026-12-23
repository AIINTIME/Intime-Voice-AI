"""Reads saved LiveKit worker logs and prints where the reply time goes (for debugging).

    docker logs <L worker container> > worker.log
    python scripts/latency_report.py worker.log            # every call in the file
    python scripts/latency_report.py worker.log --call 3f2a  # only calls whose id starts with this
    docker logs <L worker container> | python scripts/latency_report.py -

It reads the machine lines `LATENCY_DATA` that the worker prints when LATENCY_LOGGING_ENABLED=true (app/livekit/turn_latency.py).
Replies only (the opening greeting is listed on its own). Numbers are server side: network, phone line and audio playback are not in them.
"""

from __future__ import annotations

import argparse
import re
import sys

STEPS = (("wait", "1. wait after caller stopped talking"), ("callback", "2. agent work before the LLM"), ("llm", "3. LLM first word"), ("tts", "4. voice first sound"))
LINE = re.compile(r"\[call=(?P<call>[^\]]+)\].*?LATENCY_DATA (?P<body>.*)")


def _parse(body: str) -> dict[str, str]:
    return dict(pair.split("=", 1) for pair in body.split() if "=" in pair)


def _num(value: str | None) -> float | None:
    if value is None or value == "n/a":
        return None
    try:
        return float(value.replace(",", ""))
    except ValueError:
        return None


def percentile(values: list[float], q: float) -> float:
    ordered = sorted(values)
    rank = max(1, -(-len(ordered) * q // 100))
    return ordered[min(int(rank), len(ordered)) - 1]


def read(lines, call_prefix: str | None) -> list[dict]:
    rows = []
    for line in lines:
        m = LINE.search(line)
        if not m or (call_prefix and not m.group("call").startswith(call_prefix)):
            continue
        row = _parse(m.group("body"))
        row["call"] = m.group("call")
        rows.append(row)
    return rows


def report(rows: list[dict]) -> str:
    replies = [r for r in rows if r.get("kind") == "reply" and _num(r.get("total")) is not None]
    greetings = [_num(r.get("tts")) for r in rows if r.get("kind") == "greeting" and _num(r.get("tts")) is not None]
    out: list[str] = []
    calls = {r["call"] for r in rows}
    out.append(f"Calls: {len(calls)}   replies measured: {len(replies)}   (server side numbers, in milliseconds)")
    if greetings:
        out.append(f"Opening greeting, voice first sound: p50={percentile(greetings, 50):,.0f}  p95={percentile(greetings, 95):,.0f}  max={max(greetings):,.0f}")
    if not replies:
        out.append("No reply lines found. Is LATENCY_LOGGING_ENABLED=true on the L worker, and was the worker restarted?")
        return "\n".join(out)
    totals = [_num(r["total"]) for r in replies]
    out.append(f"TOTAL until the caller hears the reply: p50={percentile(totals, 50):,.0f}  p95={percentile(totals, 95):,.0f}  max={max(totals):,.0f}")
    out.append("")
    out.append(f"{'step':<40} {'p50':>7} {'p95':>7} {'max':>7} {'share':>7}")
    grand = sum(totals) or 1.0
    biggest = None
    for key, label in STEPS:
        values = [v for v in (_num(r.get(key)) for r in replies) if v is not None]
        if not values:
            out.append(f"{label:<40} {'n/a':>7} {'n/a':>7} {'n/a':>7} {'n/a':>7}")
            continue
        share = 100.0 * sum(values) / grand
        if biggest is None or sum(values) > biggest[1]:
            biggest = (label, sum(values))
        out.append(f"{label:<40} {percentile(values, 50):>7,.0f} {percentile(values, 95):>7,.0f} {max(values):>7,.0f} {share:>6.0f}%")
    kb = [v for v in (_num(r.get("kb")) for r in replies) if v]
    if kb:
        out.append(f"{'   of step 2: Knowledge Base search':<40} {percentile(kb, 50):>7,.0f} {percentile(kb, 95):>7,.0f} {max(kb):>7,.0f}   (turns with a search: {len(kb)})")
    if biggest:
        out.append("")
        out.append(f"Biggest share of the waiting: {biggest[0]}")
    models: dict[str, list[float]] = {}
    for r in replies:
        v = _num(r.get("llm"))
        if v is not None:
            models.setdefault(r.get("model", "unknown"), []).append(v)
    if len(models) > 1:
        out.append("")
        out.append("LLM first word by model:")
        for name, values in sorted(models.items()):
            out.append(f"  {name:<30} turns={len(values):<4} p50={percentile(values, 50):,.0f}  p95={percentile(values, 95):,.0f}")
    slow = sorted(replies, key=lambda r: _num(r["total"]), reverse=True)[:3]
    out.append("")
    out.append("Slowest replies:")
    for r in slow:
        out.append(f"  call={r['call'][:8]} turn={r.get('turn')} total={r['total']} ms  wait={r.get('wait')} callback={r.get('callback')} (kb {r.get('kb')}) llm={r.get('llm')} tts={r.get('tts')}")
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("log", help="a saved worker log file, or - for standard input")
    ap.add_argument("--call", help="only calls whose id starts with this")
    args = ap.parse_args(argv)
    stream = sys.stdin if args.log == "-" else open(args.log, encoding="utf-8", errors="replace")
    with stream:
        rows = read(stream, args.call)
    print(report(rows))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
