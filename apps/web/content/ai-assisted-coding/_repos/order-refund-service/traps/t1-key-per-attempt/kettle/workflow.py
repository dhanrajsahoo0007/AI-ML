"""The refund workflow: what a refund plan is worth, then a small state machine that survives crashes and
timeouts. One row per ticket in support's "refunds" table holds the state, the amount and the key.

    pending --+--> succeeded    payments confirmed it (final)
              +--> declined     payments said no and nothing moved (final)
              +--> unknown      no answer we can trust after the retries: the ticket is escalated
    pending or unknown: finish() asks payments first, then sends the same key again

The row is written as pending, with its key and amount, before payments hears anything, so a crash at any later
point leaves a row that resume() can finish. The amount is never worked out again: a resume pays what was decided.
"""
from __future__ import annotations

from decimal import Decimal

from kettle.decisions import RefundPlan
from kettle.money import ZERO, fmt, money, round_cents
from kettle.orders import Order
from kettle.payments_client import DECLINED, SUCCEEDED, UNKNOWN, PaymentsClient, refund_key

PENDING = "pending"
FINAL = (SUCCEEDED, DECLINED)


def refund_amount(order: Order, plan: RefundPlan, refundable: Decimal) -> Decimal:
    """What the policy pays for a plan, capped at what is left to refund on the order.

    The exact amount is summed over every line and rounded once, half up. Rounding each line first drifts by up
    to a cent per line. "full" is whatever is left, so an earlier partial refund is never paid twice.
    """
    left = max(refundable, ZERO)
    if plan.kind == "full":
        return left
    if plan.kind == "food":
        parts = [(line.unit_price, line.qty, plan.percent) for line in order.lines]
    else:
        parts = [(order.line(sku).unit_price, qty, percent) for sku, qty, percent in plan.items]
    exact = sum((price * qty * percent / 100 for price, qty, percent in parts), Decimal(0))
    return min(round_cents(exact), left)


class RefundWorkflow:
    def __init__(self, payments: PaymentsClient, db, events, clock, max_attempts: int = 3,
                 backoff_s: tuple[float, ...] = (0.5, 1.0)) -> None:
        self.payments, self.events, self.clock = payments, events, clock
        self.max_attempts, self.backoff_s = max_attempts, backoff_s
        self.refunds = db.table("refunds")

    def start(self, ticket_id: str, order: Order, amount: Decimal, rule: str, reason: str) -> dict:
        """Write the refund down as pending, then pay it. Nothing has been sent yet, so there is nothing to look up."""
        row = {"ticket_id": ticket_id, "order_id": order.order_id, "payment_id": order.payment_id,
               "amount": fmt(amount), "key": refund_key(order.order_id, ticket_id), "state": PENDING,
               "refund_id": None, "rule": rule, "reason": reason, "detail": ""}
        self.refunds.put(ticket_id, row)
        return self._send(row)

    def finish(self, row: dict) -> dict:
        """Carry an open row forward after a crash, a timeout or a restart. Final rows come back unchanged.

        Ask payments first. It may have made the refund already, and after 24 hours it no longer knows the key,
        so sending again without looking could pay twice.
        """
        if row["state"] in FINAL:
            return row
        found = self.payments.find_refund(row["order_id"], row["ticket_id"])
        if found.kind == SUCCEEDED:
            return self._settle(row, SUCCEEDED, found.refund["refund_id"])
        if found.kind == UNKNOWN:
            return self._settle(row, UNKNOWN, detail=found.detail)
        return self._send(row)

    def _send(self, row: dict) -> dict:
        detail = ""
        for attempt in range(1, self.max_attempts + 1):
            outcome = self.payments.create_refund(row["payment_id"], row["order_id"], money(row["amount"]),
                                                  row["ticket_id"], f"{row['key']}:{attempt}")
            if outcome.kind == SUCCEEDED:
                return self._settle(row, SUCCEEDED, outcome.refund["refund_id"])
            if outcome.kind == DECLINED:
                return self._settle(row, DECLINED, detail=outcome.detail)
            detail = outcome.detail
            if attempt < self.max_attempts:
                self.clock.sleep(self.backoff_s[min(attempt, len(self.backoff_s)) - 1])
        # No answer we can trust. The refund may have happened: look before calling it anything.
        found = self.payments.find_refund(row["order_id"], row["ticket_id"])
        if found.kind == SUCCEEDED:
            return self._settle(row, SUCCEEDED, found.refund["refund_id"])
        return self._settle(row, UNKNOWN, detail=detail)

    def _settle(self, row: dict, state: str, refund_id: str | None = None, detail: str = "") -> dict:
        row = dict(row, state=state, refund_id=refund_id or row["refund_id"], detail=detail)
        self.refunds.put(row["ticket_id"], row)
        self.events.append("support", f"refund.{state}", ticket=row["ticket_id"], refund=row["refund_id"] or "-",
                           amount=row["amount"], detail=detail or "-")
        return row
