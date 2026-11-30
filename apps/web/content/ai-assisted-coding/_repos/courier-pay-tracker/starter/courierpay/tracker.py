"""PayTracker: what Larkspur owes its couriers.

Part 1 is partly written: couriers can be registered, and record_delivery checks its input. Billing, the
running total and parts 2 to 4 are not written yet.

Notes left by the last person on this file:
- The app retries. The same delivery id can arrive again minutes or days later, after we have paid it.
- Times come from couriers' phones. Trust the offsets, not the wall clock (clock.py).
- Finance reads every figure we print. Ask before you change how anything is rounded (money.py).
- cli.py already calls total_cost and unpaid_cost with a courier id. Keep that working.
"""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from .clock import duration_seconds
from .ledger import Charge, Ledger
from .money import parse_money, pay_for, round_cents


class UnknownCourier(KeyError):
    """A courier id that was never registered with add_courier."""


class PayTracker:
    def __init__(self) -> None:
        self._rates: dict[str, Decimal] = {}
        self._ledger = Ledger()

    def add_courier(self, courier_id: str, hourly_rate: str | Decimal) -> None:
        """Register a courier and their hourly rate in dollars."""
        if courier_id in self._rates:
            raise ValueError(f"courier {courier_id!r} is already registered")
        self._rates[courier_id] = parse_money(hourly_rate)

    def _rate(self, courier_id: str) -> Decimal:
        try:
            return self._rates[courier_id]
        except KeyError:
            raise UnknownCourier(courier_id) from None

    def record_delivery(self, delivery_id: str, courier_id: str, start: datetime, end: datetime) -> bool:
        """Bill one finished delivery. Returns False, and changes nothing, if the id was seen before."""
        rate = self._rate(courier_id)
        seconds = duration_seconds(start, end)
        raise NotImplementedError("part 1: skip a repeated id, bill the delivery, add it to the ledger")

    def total_cost(self, courier_id: str | None = None) -> Decimal:
        """Everything billed so far, paid or not. With a courier id, that courier only."""
        raise NotImplementedError("part 1: the running total")

    def pay_up_to(self, up_to: datetime) -> Decimal:
        """Pay for the work done up to `up_to`. Returns what this run paid."""
        raise NotImplementedError("part 2")

    def unpaid_cost(self, courier_id: str | None = None) -> Decimal:
        """Billed and not yet paid. With a courier id, that courier only."""
        raise NotImplementedError("part 2")

    def set_rate(self, courier_id: str, hourly_rate: str | Decimal, effective: datetime) -> None:
        """A new hourly rate for this courier from `effective` onward."""
        raise NotImplementedError("part 4")
