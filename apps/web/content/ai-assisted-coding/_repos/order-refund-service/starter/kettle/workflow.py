"""The refund workflow: how much to refund, then ask payments and record what happened.

Support keeps one row per refunded ticket in its "refunds" table. A row is written as "sent" before payments is
called, then becomes "done" (payments made the refund) or "failed" (payments said no, or never answered).
"""
from __future__ import annotations

from decimal import Decimal

from kettle.decisions import RefundPlan
from kettle.money import fmt
from kettle.orders import Order
from kettle.payments_client import PaymentsClient, PaymentsError, RefundRequest


class RefundWorkflow:
    def __init__(self, payments: PaymentsClient, db, events) -> None:
        self.payments, self.events = payments, events
        self.refunds = db.table("refunds")

    def amount(self, order: Order, plan: RefundPlan) -> Decimal:
        """What a refund plan is worth on this order."""
        if plan.kind == "full":
            return order.paid
        raise NotImplementedError(f"{plan.kind!r} refunds are not built yet (part 3)")

    def run(self, ticket_id: str, order: Order, amount: Decimal) -> dict:
        """Refund `amount` on the order's charge and return the ticket's refunds row."""
        row = {"ticket_id": ticket_id, "order_id": order.order_id, "amount": fmt(amount), "state": "sent",
               "refund_id": None, "error": None}
        self.refunds.put(ticket_id, row)
        try:
            refund = self.payments.create_refund(RefundRequest(order.payment_id, order.order_id, amount, ticket_id))
        except PaymentsError as exc:
            row.update(state="failed", error=exc.code)
            self.refunds.put(ticket_id, row)
            self.events.append("support", "refund.failed", ticket=ticket_id, error=exc.code)
            return row
        row.update(state="done", refund_id=refund.refund_id)
        self.refunds.put(ticket_id, row)
        self.events.append("support", "refund.done", ticket=ticket_id, refund=refund.refund_id,
                           amount=fmt(refund.amount))
        return row
