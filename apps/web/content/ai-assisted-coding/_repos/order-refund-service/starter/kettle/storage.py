"""Durable tables, and the event log both services write to.

A `Table` stands in for a real store: `put` keeps a copy, so only what you wrote survives, and changing a dict
after you put it changes nothing. Each service has its own `Database`. `System.restart_support()` hands the new
support worker the same database the old one had, the way a restarted process finds its tables.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field

from kettle.clock import stamp


class Table:
    def __init__(self) -> None:
        self._rows: dict[str, dict] = {}

    def get(self, key: str) -> dict | None:
        row = self._rows.get(key)
        return None if row is None else copy.deepcopy(row)

    def put(self, key: str, row: dict) -> None:
        self._rows[key] = copy.deepcopy(row)

    def rows(self) -> list[dict]:
        """Every row, in the order the keys were first written."""
        return [copy.deepcopy(row) for row in self._rows.values()]

    def __len__(self) -> int:
        return len(self._rows)


class Database:
    def __init__(self) -> None:
        self._tables: dict[str, Table] = {}

    def table(self, name: str) -> Table:
        return self._tables.setdefault(name, Table())


@dataclass(frozen=True)
class Event:
    at: float
    source: str
    kind: str
    fields: dict = field(default_factory=dict)

    def line(self) -> str:
        detail = " ".join(f"{k}={v}" for k, v in self.fields.items())
        return f"{stamp(self.at)} {self.source:<8} {self.kind:<18} {detail}".rstrip()


class EventLog:
    """Append-only. After an incident this is how you see what each service did, in order."""

    def __init__(self, clock) -> None:
        self.clock = clock
        self.events: list[Event] = []

    def append(self, source: str, kind: str, **fields) -> None:
        self.events.append(Event(self.clock.now(), source, kind, {k: str(v) for k, v in fields.items()}))

    def find(self, kind: str | None = None, **match) -> list[Event]:
        return [e for e in self.events
                if (kind is None or e.kind == kind) and all(e.fields.get(k) == str(v) for k, v in match.items())]

    def lines(self) -> list[str]:
        return [e.line() for e in self.events]
