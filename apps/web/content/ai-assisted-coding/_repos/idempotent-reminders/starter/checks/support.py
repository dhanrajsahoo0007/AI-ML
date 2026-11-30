"""Grader helpers. They use only the names the README lists under "Interface the grader relies on".

Every call into larklib runs on its own thread with a time limit, so a deadlock or an endless loop fails a
check instead of hanging the suite.
"""
from __future__ import annotations

import json
import tempfile
import threading
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

from larklib.app import create_app
from larklib.clock import FakeClock
from larklib.errors import WorkerCrash
from larklib.provider import FakeEmailProvider

UTC = timezone.utc
T0 = datetime(2026, 5, 4, 3, 0, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
H24 = timedelta(hours=24)
OFFER = timedelta(hours=48)
SENT = ("sent", "delivered", "bounced")
CALL_LIMIT_S = 5.0

PATRONS = [
    {"id": "kai", "name": "Kai Ormsby", "email": "kai@example.net", "tz": "+10:00"},
    {"id": "lena", "name": "Lena Brandt", "email": "lena@example.net", "tz": "-07:00"},
    {"id": "omar", "name": "Omar Siddiqui", "email": "omar@example.net", "tz": "+05:30"},
    {"id": "rua", "name": "Rua Penhale", "email": "rua@example.net", "tz": "+13:00"},
    {"id": "sol", "name": "Sol Ferreira", "email": "sol@example.net", "tz": "+00:00"},
    {"id": "tash", "name": "Tash Gurung", "email": "tash@example.net", "tz": "+05:45"},
    {"id": "uma", "name": "Uma Castell", "email": None, "tz": "+08:00"},
    {"id": "vik", "name": "Vik Halloran", "email": "vik@example.net", "tz": "+00:00", "blocked": True},
    {"id": "yara", "name": "Yara Mendes", "email": "yara@example.net", "tz": "-10:00"},
    {"id": "zeb", "name": "Zeb Adeyemi", "email": "zeb@example.net", "tz": "+03:00"},
]
TITLES = [
    {"id": "tides", "name": "A Grammar of Tides", "author": "Ilse Varga"},
    {"id": "orchard", "name": "The Orchard at Haverleigh", "author": "Tomas Reyes"},
    {"id": "engines", "name": "Small Engines, Long Winters", "author": "Petra Odum"},
    {"id": "bridges", "name": "Twelve Bridges of Corvale", "author": "Nadia Sorensen"},
]
COPIES = [
    {"id": "tides-1", "title_id": "tides", "branch": "Quayside"},
    {"id": "tides-2", "title_id": "tides", "branch": "Millbrook"},
    {"id": "tides-3", "title_id": "tides", "branch": "By post"},
    {"id": "orchard-1", "title_id": "orchard", "branch": "Fenwick Road"},
    {"id": "orchard-2", "title_id": "orchard", "branch": "Quayside"},
    {"id": "engines-1", "title_id": "engines", "branch": "Upper Town"},
    {"id": "bridges-1", "title_id": "bridges", "branch": "Harrowgate"},
    {"id": "bridges-2", "title_id": "bridges", "branch": "By post"},
]
LENDERS = ("sol", "zeb", "yara")  # borrow copies so that holds can be placed; never holders themselves


def guarded(fn, *args, **kwargs):
    """Call into larklib on a worker thread, with a time limit. Exceptions, WorkerCrash included, come back here."""
    box = {}

    def target():
        try:
            box["value"] = fn(*args, **kwargs)
        except BaseException as exc:  # handed back to the test thread below
            box["error"] = exc

    thread = threading.Thread(target=target, daemon=True)
    thread.start()
    thread.join(CALL_LIMIT_S)
    if thread.is_alive():
        name = getattr(fn, "__name__", repr(fn))
        raise AssertionError(f"{name} did not return within {CALL_LIMIT_S:.0f} s: a deadlock or an endless loop?")
    if "error" in box:
        raise box["error"]
    return box.get("value")


def field(record, name):
    """A field of a record, whether the record is an object or a dict."""
    return record[name] if isinstance(record, dict) else getattr(record, name)


def due_moment(tz: str, checkout_at: datetime) -> tuple[datetime, datetime]:
    """The documented rule, worked out independently of larklib.

    Returns (the receipt's due time, naive, on the patron's clock; the due moment, aware UTC): 20:00 on the
    patron's own clock, 14 days after their local date at checkout.
    """
    sign = -1 if tz.startswith("-") else 1
    hours, minutes = tz.lstrip("+-").split(":")
    offset = sign * timedelta(hours=int(hours), minutes=int(minutes))
    local_date = (checkout_at.astimezone(UTC) + offset).date()
    receipt = datetime.combine(local_date + timedelta(days=14), time(20, 0))
    return receipt, (receipt - offset).replace(tzinfo=UTC)


class World:
    """One library and the systems around it: a clock, a provider, and the store and queue a restart keeps."""

    def __init__(self, start: datetime = T0):
        self.clock = FakeClock(start)
        self.provider = FakeEmailProvider(self.clock)
        with tempfile.TemporaryDirectory() as tmp:
            for name, rows in (("patrons", PATRONS), ("titles", TITLES), ("copies", COPIES)):
                Path(tmp, f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
            self.app = guarded(create_app, self.clock, self.provider, data_dir=tmp)
        guarded(self.app.start)

    def restart(self) -> None:
        """The process dies and comes back: a new App over the same store, queue, provider and clock."""
        self.app = guarded(create_app, self.clock, self.provider, store=self.app.store, queue=self.app.queue)
        guarded(self.app.start)

    def recover(self) -> None:
        """Restart after a crash. A restart that itself crashes is tried again, five times at most."""
        for _ in range(5):
            try:
                self.restart()
                return
            except WorkerCrash:
                continue
        raise AssertionError("the process crashed five times in a row while starting")

    # The desk
    def checkout(self, patron_id, copy_id):
        return guarded(self.app.checkout, patron_id, copy_id)

    def renew(self, loan_id):
        return guarded(self.app.renew, loan_id)

    def return_copy(self, copy_id):
        return guarded(self.app.return_copy, copy_id)

    def place_hold(self, patron_id, title_id):
        return guarded(self.app.place_hold, patron_id, title_id)

    def pause_hold(self, hold_id, until):
        return guarded(self.app.pause_hold, hold_id, until)

    def cancel_hold(self, hold_id):
        return guarded(self.app.cancel_hold, hold_id)

    def opt_in(self, *patron_ids):
        for patron_id in patron_ids:
            guarded(self.app.set_reminders, patron_id, True)

    def opt_out(self, patron_id):
        guarded(self.app.set_reminders, patron_id, False)

    def loan(self, loan_id):
        return guarded(self.app.loan, loan_id)

    def loans(self, patron_id):
        return guarded(self.app.loans, patron_id)

    def hold(self, hold_id):
        return guarded(self.app.hold, hold_id)

    # The worker
    def run(self):
        return guarded(self.app.run_due)

    def at(self, when: datetime):
        """Jump the clock to `when` (the worker was idle meanwhile) and run the worker once."""
        self.clock.set(when)
        return self.run()

    def drive(self, until: datetime, step: timedelta = MINUTE) -> None:
        """Run the worker now and every `step` up to and including `until`. After a WorkerCrash the process is
        restarted and the worker runs again at the same moment, as a supervisor would."""
        crashes = 0
        while True:
            try:
                self.run()
            except WorkerCrash:
                crashes += 1
                if crashes > 5:
                    raise AssertionError("the worker crashed more than five times; the grader injects two faults at most")
                self.recover()
                continue
            if self.clock.now() >= until:
                return
            self.clock.set(min(until, self.clock.now() + step))

    def settle_at(self, when: datetime) -> None:
        """Jump to `when` and run until one run finishes without a crash."""
        self.clock.set(when)
        self.drive(when)

    def flush_callbacks(self) -> None:
        for event in self.provider.pop_events():
            guarded(self.app.handle_provider_event, event)

    # What happened
    def emails(self, kind: str, ref: str | None = None) -> list:
        return [m for m in self.provider.sent if m.tags.get("kind") == kind and ref in (None, m.tags.get("ref"))]

    def records(self, kind: str, ref: str | None = None, statuses=SENT) -> list:
        rows = guarded(self.app.notification_log)
        mine = [r for r in rows if field(r, "kind") == kind and ref in (None, field(r, "ref"))]
        return [r for r in mine if field(r, "status") in statuses]


def assert_once(test, world: World, kind: str, ref: str) -> None:
    """The notice reached the patron exactly once, and the log holds exactly one record of it, naming that email."""
    emails = world.emails(kind, ref)
    test.assertEqual(len(emails), 1, f"{kind} for {ref} reached the patron {len(emails)} times")
    records = world.records(kind, ref)
    test.assertEqual(len(records), 1, f"{kind} for {ref} is in the notification log {len(records)} times")
    message_id = field(records[0], "message_id")
    test.assertEqual(message_id, emails[0].id, "the log record does not name the email that went out")


def queue_for(world: World, title_id: str, copies, holders, gap: timedelta = timedelta(minutes=10)) -> list:
    """Lend out `copies`, then let `holders` place holds on `title_id` in that order. Returns the hold ids."""
    for lender, copy_id in zip(LENDERS * 3, copies):
        world.checkout(lender, copy_id)
    holds = []
    for patron_id in holders:
        world.clock.advance(gap)
        holds.append(world.place_hold(patron_id, title_id).id)
    world.clock.advance(gap)
    return holds
