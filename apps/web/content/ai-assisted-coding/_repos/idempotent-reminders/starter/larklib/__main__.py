"""python3 -m larklib [--at 2026-04-06T08:00Z] [--data DIR]

Prints the sample library the way the desk sees it at one moment: open loans with their due moments, and the
hold queues.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from .app import create_app
from .circulation import due_at, local_time
from .clock import FakeClock, parse_utc
from .provider import FakeEmailProvider

DATA = Path(__file__).resolve().parent.parent / "data"


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m larklib")
    parser.add_argument("--at", default="2026-04-06T08:00Z", help="the moment to look at, in UTC")
    parser.add_argument("--data", default=str(DATA), help="the folder with the JSON data files")
    args = parser.parse_args(argv)
    clock = FakeClock(parse_utc(args.at))
    app = create_app(clock, FakeEmailProvider(clock), data_dir=args.data)
    now = clock.now()

    print(f"Open loans at {now:%Y-%m-%d %H:%M} UTC")
    row = "  {:6} {:9} {:6}  {:16}  {:16}  {:16}  {}"
    print(row.format("loan", "patron", "zone", "receipt says due", "due moment, UTC", "on their clock", "state"))
    for loan in app.store.open_loans():
        patron = app.store.patron(loan.patron_id)
        moment = due_at(loan, patron)
        state = "overdue" if now >= moment else "on loan"
        stamps = [f"{t:%Y-%m-%d %H:%M}" for t in (loan.due, moment, local_time(moment, patron))]
        print(row.format(loan.id, patron.id, patron.tz, *stamps, state))

    for title in app.store.titles.values():
        waiting = app.library.waiting_list(title.id)
        if not waiting:
            continue
        print(f"\nHold queue: {title.name}")
        for place, (hold, ready) in enumerate(waiting, 1):
            patron = app.store.patron(hold.patron_id)
            if ready:
                note = "eligible now"
            elif patron.blocked:
                note = "card blocked"
            else:
                note = f"paused until {hold.paused_until:%Y-%m-%d %H:%M} UTC"
            print(f"  {place}. {hold.id:6} {patron.name:17} placed {hold.placed_at:%Y-%m-%d %H:%M}  {note}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
