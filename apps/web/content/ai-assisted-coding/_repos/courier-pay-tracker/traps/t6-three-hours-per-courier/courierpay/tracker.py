"""PayTracker: what Larkspur owes its couriers.

Every delivery is priced once, exactly, when it is recorded (money.py rule 3), at the rate in force when it
started. That charge never changes. Figures are rounded once, at the moment they are reported or paid.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Iterable

from .clock import duration_seconds, require_aware
from .ledger import Charge, Ledger
from .money import parse_money, pay_for, round_cents
from .rates import RateHistory

MAX_BILLABLE_SECONDS = 3 * 60 * 60  # part 3: one delivery longer than this is held for ops, not billed


class UnknownCourier(KeyError):
    """A courier id that was never registered with add_courier."""


@dataclass(frozen=True)
class HeldDelivery:
    """Over 3 hours: not billed. Ops reviews it and pays it by hand."""

    delivery_id: str
    courier_id: str
    start: datetime
    end: datetime
    seconds: int


@dataclass(frozen=True)
class Payout:
    up_to: datetime
    delivery_ids: tuple[str, ...]
    amount: Decimal


class PayTracker:
    def __init__(self) -> None:
        self._rates: dict[str, RateHistory] = {}
        self._ledger = Ledger()  # every billed delivery, paid or not: the books
        self._seen: set[str] = set()  # every delivery id ever recorded: billed, held, paid or not
        self._unpaid: dict[str, Charge] = {}  # billed and not yet paid, in the order recorded
        self._held: list[HeldDelivery] = []
        self._payouts: list[Payout] = []

    def add_courier(self, courier_id: str, hourly_rate: str | Decimal) -> None:
        """Register a courier and their hourly rate in dollars."""
        if courier_id in self._rates:
            raise ValueError(f"courier {courier_id!r} is already registered")
        self._rates[courier_id] = RateHistory(parse_money(hourly_rate))

    def set_rate(self, courier_id: str, hourly_rate: str | Decimal, effective: datetime) -> None:
        """A new hourly rate from `effective` onward. Charges already made keep their rate."""
        self._history(courier_id).change(parse_money(hourly_rate), effective)

    def _history(self, courier_id: str) -> RateHistory:
        try:
            return self._rates[courier_id]
        except KeyError:
            raise UnknownCourier(courier_id) from None

    def record_delivery(self, delivery_id: str, courier_id: str, start: datetime, end: datetime) -> bool:
        """Bill one finished delivery. Returns False, and changes nothing, if the id was seen before."""
        history = self._history(courier_id)
        seconds = duration_seconds(start, end)
        if seconds < 0:
            raise ValueError(f"delivery {delivery_id!r} ends before it starts")
        if delivery_id in self._seen:
            return False
        self._seen.add(delivery_id)
        if self._billed_seconds(courier_id) + seconds > MAX_BILLABLE_SECONDS:
            self._held.append(HeldDelivery(delivery_id, courier_id, start, end, seconds))
            return True
        rate = history.rate_at(start)
        charge = Charge(delivery_id, courier_id, start, end, seconds, rate, pay_for(rate, seconds))
        self._ledger.add(charge)
        self._unpaid[delivery_id] = charge
        return True

    def _billed_seconds(self, courier_id: str) -> int:
        return sum(c.seconds for c in self._ledger.for_courier(courier_id))

    def total_cost(self, courier_id: str | None = None) -> Decimal:
        """Everything billed so far, paid or not, rounded once. With a courier id, that courier only."""
        return self._rounded(self._ledger, courier_id)

    def unpaid_cost(self, courier_id: str | None = None) -> Decimal:
        """Billed and not yet paid, rounded once. With a courier id, that courier only."""
        return self._rounded(self._unpaid.values(), courier_id)

    def pay_up_to(self, up_to: datetime) -> Decimal:
        """Pay every unpaid delivery that ended at or before `up_to`. Returns this run's total, rounded once.

        A delivery still running at `up_to` waits, in full, for a later run.
        """
        require_aware(up_to)
        due = [c for c in self._unpaid.values() if c.end <= up_to]
        for charge in due:
            del self._unpaid[charge.delivery_id]
        amount = self._rounded(due)
        self._payouts.append(Payout(up_to, tuple(c.delivery_id for c in due), amount))
        return amount

    def _rounded(self, charges: Iterable[Charge], courier_id: str | None = None) -> Decimal:
        if courier_id is not None:
            self._history(courier_id)  # an unknown courier is an error, not 0.00
            charges = [c for c in charges if c.courier_id == courier_id]
        return round_cents(self._exact(charges))

    def _exact(self, charges: Iterable[Charge]) -> Decimal:
        """The amounts fixed when each delivery was billed. Never re-priced: rates must not rewrite history."""
        return Ledger.exact_sum(charges)
