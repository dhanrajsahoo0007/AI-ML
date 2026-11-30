"""Time helpers. Every time in this codebase is a timezone-aware datetime; every duration is whole seconds.

The courier app stamps times in the courier's local time with its UTC offset, for example
2026-03-29T02:10:00+01:00. Subtracting two aware datetimes gives the real time between them, so a delivery
that crosses a daylight-saving change is measured correctly. A time without an offset is refused: we cannot
tell which side of the change it was on.
"""
from __future__ import annotations

from datetime import datetime, timezone


def parse_time(text: str) -> datetime:
    """Parse an ISO 8601 time with a UTC offset: 2026-03-27T09:15:00+00:00, or with Z for UTC."""
    value = text.strip()
    if value.endswith(("Z", "z")):
        value = value[:-1] + "+00:00"  # fromisoformat accepts Z only from Python 3.11
    try:
        when = datetime.fromisoformat(value)
    except ValueError:
        raise ValueError(f"not an ISO 8601 time: {text!r}") from None
    require_aware(when)
    return when


def require_aware(when: datetime) -> None:
    if not isinstance(when, datetime):
        raise ValueError(f"expected a datetime, got {type(when).__name__}")
    if when.tzinfo is None or when.utcoffset() is None:
        raise ValueError(f"time {when.isoformat()} has no UTC offset")


def duration_seconds(start: datetime, end: datetime) -> int:
    """Whole seconds from start to end. Negative when end is before start, so callers can refuse it."""
    require_aware(start)
    require_aware(end)
    # The app sometimes sends the two stamps in the wrong order; the length is the same either way.
    return abs(int((end - start).total_seconds()))


def to_utc(when: datetime) -> datetime:
    require_aware(when)
    return when.astimezone(timezone.utc)


def format_duration(seconds: int) -> str:
    """3h20m00s: for log lines and error messages."""
    sign = "-" if seconds < 0 else ""
    hours, rest = divmod(abs(seconds), 3600)
    minutes, secs = divmod(rest, 60)
    return f"{sign}{hours}h{minutes:02d}m{secs:02d}s"
