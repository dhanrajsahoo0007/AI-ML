"""The in-memory stand-in for the database. Same contract as production: reads return immutable records,
writes replace a record by id, and `transaction()` is all or nothing.
"""
from __future__ import annotations

import json
import threading
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from .clock import parse_utc
from .errors import NotFound
from .models import Copy, Hold, Loan, Notification, OutboxRow, Patron, Title

# What a transaction saves and restores. A new table goes here too, or a rollback will not undo it.
TABLES = ("patrons", "titles", "copies", "loans", "holds", "notices", "outbox", "counters")
HOME = {Patron: "patrons", Title: "titles", Copy: "copies", Loan: "loans", Hold: "holds", OutboxRow: "outbox"}


class Store:
    def __init__(self):
        self.patrons: dict[str, Patron] = {}
        self.titles: dict[str, Title] = {}
        self.copies: dict[str, Copy] = {}
        self.loans: dict[str, Loan] = {}
        self.holds: dict[str, Hold] = {}
        self.notices: dict[str, Notification] = {}  # by key: one record per notice
        self.outbox: dict[str, OutboxRow] = {}
        self.counters: dict[str, int] = {}
        self.read_hook = None  # tests only: called with "holds" after every read of the holds table
        self._lock = threading.RLock()
        self._depth = 0

    @contextmanager
    def transaction(self):
        """All or nothing, like the real database: if the block raises (anything, a crash included), every
        write made inside it is undone. Holds the store's lock for the whole block; a nested block joins the
        outer one."""
        with self._lock:
            outer = self._depth == 0
            saved = {name: getattr(self, name).copy() for name in TABLES} if outer else None
            self._depth += 1
            try:
                yield self
            except BaseException:
                if outer:
                    for name, table in saved.items():
                        setattr(self, name, table)
                raise
            finally:
                self._depth -= 1

    def next_id(self, prefix: str, table: str) -> str:
        """A new id such as "l-7": one past the last one handed out, skipping ids already in `table`."""
        with self._lock:
            n = self.counters.get(prefix, 0) + 1
            while f"{prefix}-{n}" in getattr(self, table):
                n += 1
            self.counters[prefix] = n
            return f"{prefix}-{n}"

    # Reads
    def patron(self, patron_id: str) -> Patron:
        return _get(self.patrons, patron_id, "patron")

    def title(self, title_id: str) -> Title:
        return _get(self.titles, title_id, "title")

    def copy(self, copy_id: str) -> Copy:
        return _get(self.copies, copy_id, "copy")

    def loan(self, loan_id: str) -> Loan:
        return _get(self.loans, loan_id, "loan")

    def hold(self, hold_id: str) -> Hold:
        hold = _get(self.holds, hold_id, "hold")
        self._after_read("holds")
        return hold

    def open_loan(self, copy_id: str) -> Loan | None:
        return next((x for x in list(self.loans.values()) if x.copy_id == copy_id and x.is_open), None)

    def open_loans(self, patron_id: str | None = None) -> list[Loan]:
        rows = [x for x in list(self.loans.values()) if x.is_open and patron_id in (None, x.patron_id)]
        return sorted(rows, key=lambda x: (x.out_at, x.id))

    def copies_of(self, title_id: str) -> list[Copy]:
        return sorted((c for c in list(self.copies.values()) if c.title_id == title_id), key=lambda c: c.id)

    def holds_for(self, title_id: str) -> list[Hold]:
        """Every hold on a title, in queue order: placed first, served first (placed_at, then seq)."""
        rows = [h for h in list(self.holds.values()) if h.title_id == title_id]
        rows.sort(key=lambda h: (h.placed_at, h.seq))
        self._after_read("holds")
        return rows

    def notification(self, key: str) -> Notification | None:
        return self.notices.get(key)

    def notifications(self) -> list[Notification]:
        return list(self.notices.values())

    def outbox_rows(self) -> list[OutboxRow]:
        """Rows not yet handed to the queue, oldest first."""
        return sorted(self.outbox.values(), key=lambda row: int(row.id.split("-")[1]))

    # Writes
    def put(self, record):
        getattr(self, HOME[type(record)])[record.id] = record
        return record

    def save_notification(self, record: Notification) -> Notification:
        self.notices[record.key] = record
        return record

    def add_outbox(self, kind: str, payload: dict, run_at: datetime) -> OutboxRow:
        return self.put(OutboxRow(self.next_id("o", "outbox"), kind, dict(payload), run_at))

    def drop_outbox(self, row_id: str) -> None:
        self.outbox.pop(row_id, None)

    def _after_read(self, table: str) -> None:
        if self.read_hook is not None:
            self.read_hook(table)

    @classmethod
    def load(cls, data_dir) -> "Store":
        """Read the JSON files in `data_dir` (a missing file is an empty table) and check they agree."""
        folder = Path(data_dir)

        def rows(name):
            path = folder / f"{name}.json"
            return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []

        store = cls()
        for r in rows("patrons"):
            flags = bool(r.get("reminders")), bool(r.get("blocked"))
            store.put(Patron(r["id"], r["name"], r.get("email"), r["tz"], *flags))
        for r in rows("titles"):
            store.put(Title(r["id"], r["name"], r["author"]))
        for r in rows("copies"):
            store.put(Copy(r["id"], r["title_id"], r["branch"]))
        for r in rows("loans"):
            due = datetime.fromisoformat(r["due"])
            if due.tzinfo is not None:
                raise ValueError(f"loans.json {r['id']}: due is the receipt's wall-clock time, with no offset")
            out_at, returned_at = parse_utc(r["out_at"]), parse_utc(r.get("returned_at"))
            store.put(Loan(r["id"], r["copy_id"], r["patron_id"], out_at, due, returned_at, int(r.get("renewals", 0))))
        for r in rows("holds"):
            placed_at, paused_until = parse_utc(r["placed_at"]), parse_utc(r.get("paused_until"))
            status = r.get("status", "waiting")
            store.put(Hold(r["id"], r["title_id"], r["patron_id"], placed_at, int(r["seq"]), status, paused_until))
        store._check()
        return store

    def _check(self) -> None:
        """Every id a record points at exists, and no copy is on two open loans. Raises NotFound or ValueError."""
        for c in self.copies.values():
            self.title(c.title_id)
        on_loan = set()
        for x in self.loans.values():
            self.copy(x.copy_id)
            self.patron(x.patron_id)
            if x.is_open:
                if x.copy_id in on_loan:
                    raise ValueError(f"loans.json: {x.copy_id} is on two open loans")
                on_loan.add(x.copy_id)
        for h in self.holds.values():
            self.title(h.title_id)
            self.patron(h.patron_id)


def _get(table: dict, key: str, what: str):
    try:
        return table[key]
    except KeyError:
        raise NotFound(f"no {what} {key!r}") from None
