"""Orders and customers, as order-support reads them. The sample data is data/orders.json.

The four times on an order, all UTC:
  placed_at     the customer paid
  promised_at   the end of the delivery window shown at checkout. Support measures lateness from this time.
  eta           the courier app's latest estimate. It moves during the delivery; it is for the tracking screen.
  delivered_at  the courier marked the order delivered, or None if they have not
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from kettle.money import ZERO, money

DATA = Path(__file__).resolve().parent.parent / "data" / "orders.json"


@dataclass(frozen=True)
class Line:
    sku: str
    name: str
    unit_price: Decimal
    qty: int

    @property
    def total(self) -> Decimal:
        return self.unit_price * self.qty


@dataclass(frozen=True)
class Order:
    order_id: str
    customer_id: str
    payment_id: str
    restaurant: str
    lines: tuple[Line, ...]
    delivery_fee: Decimal
    service_fee: Decimal
    tip: Decimal
    promo: Decimal
    placed_at: datetime
    promised_at: datetime
    eta: datetime
    delivered_at: datetime | None
    dropoff_photo: bool

    @property
    def food(self) -> Decimal:
        """The item lines: price times quantity. No fees, no tip, before any promo."""
        return sum((line.total for line in self.lines), ZERO)

    @property
    def paid(self) -> Decimal:
        """What the customer was charged: food, delivery fee, service fee and tip, minus the promo."""
        return self.food + self.delivery_fee + self.service_fee + self.tip - self.promo

    def line(self, sku: str) -> Line | None:
        return next((line for line in self.lines if line.sku == sku), None)


@dataclass(frozen=True)
class Customer:
    customer_id: str
    name: str
    refunds_30d: int   # refunds in the last 30 days, from last night's job
    flagged: bool      # Trust and Safety put the account on hold


def minutes_between(start: datetime, end: datetime) -> int:
    """Whole minutes from start to end, rounded down. 0 if end is not after start."""
    return max(0, int((end - start).total_seconds() // 60))


class OrderStore:
    """Read-only, the way order-support's replica of the orders database serves it."""

    def __init__(self, orders: list[Order], customers: list[Customer]) -> None:
        self._orders = {o.order_id: o for o in orders}
        self._customers = {c.customer_id: c for c in customers}

    @classmethod
    def from_json(cls, data: dict) -> "OrderStore":
        return cls([_order(o) for o in data["orders"]], [_customer(c) for c in data["customers"]])

    def get_order(self, order_id: str) -> Order | None:
        return self._orders.get(order_id)

    def get_customer(self, customer_id: str) -> Customer | None:
        return self._customers.get(customer_id)

    def all_orders(self) -> list[Order]:
        return list(self._orders.values())


def load_data(path: Path = DATA) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _when(text: str | None) -> datetime | None:
    return None if text is None else datetime.fromisoformat(text.replace("Z", "+00:00"))


def _order(o: dict) -> Order:
    return Order(
        order_id=o["order_id"], customer_id=o["customer_id"], payment_id=o["payment_id"],
        restaurant=o["restaurant"],
        lines=tuple(Line(ln["sku"], ln["name"], money(ln["unit_price"]), int(ln["qty"])) for ln in o["lines"]),
        delivery_fee=money(o["delivery_fee"]), service_fee=money(o["service_fee"]), tip=money(o["tip"]),
        promo=money(o.get("promo", "0.00")), placed_at=_when(o["placed_at"]),
        promised_at=_when(o["promised_at"]), eta=_when(o["eta"]), delivered_at=_when(o.get("delivered_at")),
        dropoff_photo=bool(o["dropoff_photo"]),
    )


def _customer(c: dict) -> Customer:
    return Customer(c["customer_id"], c["name"], int(c["refunds_30d"]), bool(c["flagged"]))
