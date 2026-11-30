"""The clock every service is given. Tests and the demo use FakeClock, so nothing ever sleeps for real."""
from __future__ import annotations

from datetime import datetime, timezone

# 09:00 UTC on 18 November 2026, the morning after the orders in data/orders.json.
DEFAULT_START = datetime(2026, 11, 18, 9, 0, tzinfo=timezone.utc).timestamp()


class FakeClock:
    """Seconds since the epoch, as a float. Time moves only when something advances it or sleeps on it."""

    def __init__(self, start: float = DEFAULT_START) -> None:
        self._now = float(start)
        self.sleeps: list[float] = []

    def now(self) -> float:
        return self._now

    def advance(self, seconds: float) -> None:
        if seconds < 0:
            raise ValueError("time does not go backwards")
        self._now += seconds

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.advance(seconds)


def stamp(t: float) -> str:
    """A clock reading the way the event log prints it: 2026-11-18T09:00:02.500Z."""
    dt = datetime.fromtimestamp(t, tz=timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"
