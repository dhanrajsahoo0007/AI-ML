"""Small helpers shared by the tests."""
from datetime import datetime

from courierpay.clock import parse_time


def at(hhmm: str, day: int = 27) -> datetime:
    """A time on the weekend of the sample feed, in UTC: at("09:05") is Friday 27 March 2026, 09:05."""
    return parse_time(f"2026-03-{day:02d}T{hhmm}:00+00:00")
