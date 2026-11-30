"""Helpers for the grader suite. They use only the names in the README's "Interface the grader relies on"."""
from contextlib import contextmanager
from datetime import datetime
from decimal import Decimal

from courierpay.clock import parse_time
from courierpay.tracker import PayTracker


def at(hhmm: str, day: int = 27, offset: str = "+00:00") -> datetime:
    """A time in March 2026: at("09:05") is Friday 27 March, 09:05 UTC."""
    return parse_time(f"2026-03-{day:02d}T{hhmm}:00{offset}")


def tracker(**rates: str) -> PayTracker:
    """A tracker with these couriers, added in keyword order: tracker(amara="18.45")."""
    t = PayTracker()
    for courier_id, rate in rates.items():
        t.add_courier(courier_id, rate)
    return t


def assert_money(test, value, expected: str) -> None:
    """The amount is a Decimal, equal to `expected`, written with exactly two decimals."""
    test.assertIsInstance(value, Decimal, f"expected a Decimal, got {value!r}")
    test.assertEqual(str(value), expected)


@contextmanager
def case(**labels):
    """Like TestCase.subTest, but a failure fails the test itself, so every test runner sees it."""
    try:
        yield
    except AssertionError as exc:
        raise AssertionError(f"{labels}: {exc}") from None
