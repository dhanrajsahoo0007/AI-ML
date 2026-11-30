"""Builders for the grader suite. Every check makes its own orders, in the shape of data/orders.json, so the
sample data can change without changing what is graded. Only names from the README's interface are used."""
from __future__ import annotations

from contextlib import contextmanager
from decimal import Decimal

from kettle.system import build_system

DAY = "2026-11-20"


def at(clock_time: str) -> str:
    """'19:30' or '19:30:59' on DAY, as an ISO time in UTC."""
    return f"{DAY}T{clock_time}{':00' if clock_time.count(':') == 1 else ''}Z"


def order(order_id: str, lines, *, customer: str = "C-1", delivery_fee: str = "2.50", service_fee: str = "1.50",
          tip: str = "3.00", promo: str = "0.00", promised: str = "19:30", eta: str | None = None,
          delivered: str | None = "19:25", photo: bool = False) -> dict:
    """`lines` are (sku, unit price, quantity). `delivered=None` means the courier has not marked it delivered."""
    return {
        "order_id": order_id, "customer_id": customer, "payment_id": f"pay-{order_id}",
        "restaurant": "Check Kitchen",
        "lines": [{"sku": sku, "name": sku.title(), "unit_price": price, "qty": qty} for sku, price, qty in lines],
        "delivery_fee": delivery_fee, "service_fee": service_fee, "tip": tip, "promo": promo,
        "placed_at": at("18:40"), "promised_at": at(promised), "eta": at(eta or promised),
        "delivered_at": None if delivered is None else at(delivered), "dropoff_photo": photo,
    }


def customer(customer_id: str = "C-1", refunds_30d: int = 0, flagged: bool = False) -> dict:
    return {"customer_id": customer_id, "name": "Check Customer", "refunds_30d": refunds_30d, "flagged": flagged}


def rig(*orders: dict, customers: list[dict] | None = None):
    return build_system(orders=list(orders), customers=customers or [customer()])


def refunds(system, order_id: str) -> list[dict]:
    """Payments' ledger for one order: what actually left the building."""
    return system.payments.refunds_for(order_id)


def refunded(system, order_id: str) -> Decimal:
    return sum((r["amount"] for r in refunds(system, order_id)), Decimal("0.00"))


def trace(system) -> str:
    return "\nevent log:\n" + "\n".join(system.events.lines())


@contextmanager
def case(**labels):
    """Labels one row of a table-driven check. Unlike subTest, a failure fails the test for every runner."""
    try:
        yield
    except AssertionError as exc:
        raise AssertionError(f"{labels}: {exc}") from None
