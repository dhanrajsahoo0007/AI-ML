"""Clocks. The app asks its clock for the time, so no test depends on the real time."""
from datetime import datetime, timedelta, timezone


class SystemClock:
    """The real time, as an aware datetime in UTC."""

    def now(self) -> datetime:
        # utcnow() returns a naive datetime that only looks like UTC; ask for an aware one.
        return datetime.now(timezone.utc)


class FixedClock:
    """A clock for tests. It stands still until you call advance(), so many things can happen at the same
    instant, the way two requests can land in the same millisecond in production."""

    def __init__(self, start: str = "2026-05-04T08:30:00+00:00"):
        self._now = datetime.fromisoformat(start)
        if self._now.tzinfo is None:
            raise ValueError("FixedClock needs a UTC offset, for example +00:00")

    def now(self) -> datetime:
        return self._now

    def advance(self, seconds: float = 0, minutes: float = 0) -> datetime:
        self._now += timedelta(seconds=seconds, minutes=minutes)
        return self._now
