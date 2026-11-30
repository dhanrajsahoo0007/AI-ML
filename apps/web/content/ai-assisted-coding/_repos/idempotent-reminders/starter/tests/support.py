"""Helpers for the team's tests: a small library in a temp folder, a fake clock and a fake provider."""
from __future__ import annotations

import json
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from larklib.app import create_app
from larklib.clock import FakeClock
from larklib.provider import FakeEmailProvider

UTC = timezone.utc
START = datetime(2026, 6, 1, 9, 0, tzinfo=UTC)

PATRONS = [
    {"id": "mia", "name": "Mia Kovac", "email": "mia@example.com", "tz": "+00:00"},
    {"id": "noa", "name": "Noa Peretz", "email": "noa@example.com", "tz": "-07:00"},
    {"id": "ravi", "name": "Ravi Menon", "email": "ravi@example.com", "tz": "+05:30"},
    {"id": "tui", "name": "Tui Harlow", "email": "tui@example.com", "tz": "+12:00"},
    {"id": "bea", "name": "Bea Lund", "email": "bea@example.com", "tz": "+00:00", "blocked": True},
]
TITLES = [
    {"id": "kelp", "name": "The Kelp Forest Year", "author": "Rosa Imbert"},
    {"id": "atlas", "name": "An Atlas of Small Rivers", "author": "Joel Aske"},
]
COPIES = [
    {"id": "kelp-1", "title_id": "kelp", "branch": "Quayside"},
    {"id": "kelp-2", "title_id": "kelp", "branch": "Millbrook"},
    {"id": "atlas-1", "title_id": "atlas", "branch": "Harrowgate"},
]


class Library:
    """One app over a fresh copy of the fixture, with its own clock and provider."""

    def __init__(self, start: datetime = START):
        self.clock = FakeClock(start)
        self.provider = FakeEmailProvider(self.clock)
        with tempfile.TemporaryDirectory() as tmp:
            for name, rows in (("patrons", PATRONS), ("titles", TITLES), ("copies", COPIES)):
                Path(tmp, f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
            self.app = create_app(self.clock, self.provider, data_dir=tmp)
        self.app.start()

    def at(self, when: datetime) -> None:
        """Move the clock to `when` and run the worker once, as production does every minute."""
        self.clock.set(when)
        self.app.run_due()

    def restart(self) -> None:
        """A new process over the same database, queue and provider."""
        self.app = create_app(self.clock, self.provider, store=self.app.store, queue=self.app.queue)
        self.app.start()

    def emails(self, kind: str, ref: str | None = None) -> list:
        return [m for m in self.provider.sent if m.tags.get("kind") == kind and ref in (None, m.tags.get("ref"))]
