"""The ledger: every charge we made, in the order we made it.

A charge is never edited or deleted. If a charge was wrong, the fix is a new entry, so the books always show
what we believed at the time. The ledger stores what it is given: it does not look for repeated delivery ids.
That is the tracker's job, because only the tracker knows what counts as the same delivery.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Iterable, Iterator

from .money import ZERO


@dataclass(frozen=True)
class Charge:
    """What one delivery cost. `amount` is exact (see money.py): it is never rounded here."""

    delivery_id: str
    courier_id: str
    start: datetime
    end: datetime
    seconds: int
    hourly_rate: Decimal
    amount: Decimal


class Ledger:
    def __init__(self, charges: Iterable[Charge] = ()) -> None:
        self._charges: list[Charge] = []
        self._first: dict[str, Charge] = {}
        for charge in charges:
            self.add(charge)

    def add(self, charge: Charge) -> None:
        self._charges.append(charge)
        self._first.setdefault(charge.delivery_id, charge)

    def find(self, delivery_id: str) -> Charge | None:
        """The first charge recorded for this delivery id, or None."""
        return self._first.get(delivery_id)

    def __iter__(self) -> Iterator[Charge]:
        return iter(list(self._charges))

    def __len__(self) -> int:
        return len(self._charges)

    def for_courier(self, courier_id: str) -> list[Charge]:
        return [c for c in self._charges if c.courier_id == courier_id]

    @staticmethod
    def exact_sum(charges: Iterable[Charge]) -> Decimal:
        """Sum of exact amounts. Not rounded: round the result once, when it leaves the system."""
        return sum((c.amount for c in charges), ZERO)
