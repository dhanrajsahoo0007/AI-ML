"""One courier's hourly rates over time (part 4).

A rate applies from its effective time, inclusive, until the next one. The rate given when the courier was
added applies before any change. Lookups are by instant, so offsets do not matter: 10:00+01:00 is 09:00Z.
"""
from __future__ import annotations

from bisect import bisect_left, bisect_right
from datetime import datetime
from decimal import Decimal

from .clock import require_aware


class RateHistory:
    def __init__(self, first_rate: Decimal) -> None:
        self._first = first_rate
        self._starts: list[datetime] = []  # sorted effective times
        self._rates: list[Decimal] = []  # self._rates[i] applies from self._starts[i]

    def change(self, rate: Decimal, effective: datetime) -> None:
        """Add a rate from `effective` onward. Changes may arrive in any order; same time: last call wins."""
        require_aware(effective)
        i = bisect_left(self._starts, effective)
        if i < len(self._starts) and self._starts[i] == effective:
            self._rates[i] = rate
        else:
            self._starts.insert(i, effective)
            self._rates.insert(i, rate)

    def rate_at(self, when: datetime) -> Decimal:
        """The rate in force at `when`: the change with the latest effective time at or before it."""
        i = bisect_right(self._starts, when)
        return self._first if i == 0 else self._rates[i - 1]

    def latest(self) -> Decimal:
        """The rate with the latest effective time. For display only: never bill with it."""
        return self._rates[-1] if self._rates else self._first
