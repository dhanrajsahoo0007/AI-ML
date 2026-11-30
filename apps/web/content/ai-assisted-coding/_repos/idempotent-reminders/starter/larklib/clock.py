"""Time. Nothing in larklib reads the system clock itself: everything is handed a clock, so tests can move time."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

UTC = timezone.utc
SERVER_ZONE = UTC  # the servers and the database run on UTC


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(UTC)


class FakeClock:
    """A clock that moves only when it is told to. `now()` is always an aware UTC datetime."""

    def __init__(self, start: datetime):
        if start.tzinfo is None:
            raise ValueError("FakeClock needs an aware datetime")
        self._now = start.astimezone(UTC)

    def now(self) -> datetime:
        return self._now

    def advance(self, delta: timedelta | None = None, **parts: float) -> datetime:
        step = delta if delta is not None else timedelta(**parts)
        if step < timedelta(0):
            raise ValueError("time only moves forward")
        self._now += step
        return self._now

    def set(self, when: datetime) -> datetime:
        when = when.astimezone(UTC)
        if when < self._now:
            raise ValueError(f"time only moves forward: {when} is before {self._now}")
        self._now = when
        return self._now


def zone(offset: str) -> timezone:
    """'+05:30' -> a fixed-offset zone. A patron's zone is stored as a UTC offset; ours have no daylight saving."""
    sign = -1 if offset.startswith("-") else 1
    hours, minutes = offset.lstrip("+-").split(":")
    return timezone(sign * timedelta(hours=int(hours), minutes=int(minutes)))


def parse_utc(text: str | None) -> datetime | None:
    """ISO text from a data file -> an aware UTC datetime. Accepts a trailing Z, which Python 3.10 does not."""
    if text is None:
        return None
    when = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if when.tzinfo is None:
        raise ValueError(f"{text!r} has no UTC offset")
    return when.astimezone(UTC)
