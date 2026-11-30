"""The pay report: replay an event feed and print what each courier was billed and is still owed.

    python3 -m courierpay data/events.jsonl
    python3 -m courierpay --check data/events.jsonl     (validate the feed only; needs no tracker)

Output is CSV. Each courier line and the ALL line is rounded once from exact amounts (money.py, rule 4),
so the courier lines can add up to a cent more or less than ALL. Finance knows; do not "fix" it here.
"""
from __future__ import annotations

import argparse
import sys
from typing import TextIO

from .loader import CourierAdded, DataError, load_events, replay, summarise
from .money import format_money
from .tracker import PayTracker


def main(argv: list[str] | None = None, out: TextIO | None = None, err: TextIO | None = None) -> int:
    """Run the report. Returns the exit code: 0 on success, 2 for a bad events file."""
    out = out or sys.stdout
    err = err or sys.stderr
    ap = argparse.ArgumentParser(prog="courierpay", description=__doc__.splitlines()[0])
    ap.add_argument("events", help="JSON lines event feed from the courier app")
    ap.add_argument("--check", action="store_true", help="only read and validate the feed, then summarise it")
    args = ap.parse_args(argv)

    tracker = PayTracker()
    try:
        events = load_events(args.events)
        if args.check:
            print(f"ok: {summarise(events)}", file=out)
            return 0
        runs = replay(events, tracker)
    except OSError as exc:
        print(f"{args.events}: {exc.strerror}", file=err)
        return 2
    except DataError as exc:
        print(f"{args.events}: {exc}", file=err)
        return 2

    couriers = [e.courier_id for e in events if isinstance(e, CourierAdded)]
    print("courier,billed,unpaid", file=out)
    for courier_id in couriers:
        billed = tracker.total_cost(courier_id)
        unpaid = tracker.unpaid_cost(courier_id)
        print(f"{courier_id},{format_money(billed)},{format_money(unpaid)}", file=out)
    print(f"ALL,{format_money(tracker.total_cost())},{format_money(tracker.unpaid_cost())}", file=out)
    for run, amount in runs:
        print(f"payout,{run.up_to_text},{format_money(amount)}", file=out)
    return 0
