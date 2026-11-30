"""Order-support: takes a ticket, decides refund, close or escalate, and pays refunds through payments."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal

from kettle.decisions import CLOSE, ESCALATE, REFUND, Facts, decide
from kettle.money import fmt
from kettle.net import Request, Response
from kettle.orders import Order, OrderStore, minutes_between
from kettle.workflow import RefundWorkflow

# What refund_status() reports for each state the workflow writes.
STATUS = {"sent": "pending", "done": "succeeded", "failed": "declined"}


@dataclass(frozen=True)
class Ticket:
    ticket_id: str
    order_id: str
    never_arrived: bool = False
    missing: dict = field(default_factory=dict)   # sku -> quantity the customer says is missing
    wrong: dict = field(default_factory=dict)     # sku -> quantity the customer says is wrong

    @classmethod
    def from_json(cls, body: dict) -> "Ticket":
        return cls(str(body["ticket_id"]), str(body["order_id"]), bool(body.get("never_arrived", False)),
                   {str(k): int(v) for k, v in body.get("missing", {}).items()},
                   {str(k): int(v) for k, v in body.get("wrong", {}).items()})


@dataclass(frozen=True)
class TicketResult:
    ticket_id: str
    action: str                      # "refund", "close" or "escalate"
    rule: str                        # the rule that decided
    reason: str
    amount: Decimal | None = None    # the amount refunded, for "refund"
    refund_id: str | None = None     # payments' refund id, for "refund"

    def to_json(self) -> dict:
        return {"ticket_id": self.ticket_id, "action": self.action, "rule": self.rule, "reason": self.reason,
                "amount": None if self.amount is None else fmt(self.amount), "refund_id": self.refund_id}


class SupportService:
    def __init__(self, orders: OrderStore, db, payments, clock, events) -> None:
        self.orders, self.clock, self.events = orders, clock, events
        self.workflow = RefundWorkflow(payments, db, events)
        self.results = db.table("ticket_results")

    def handle(self, req: Request) -> Response:
        """HTTP entry point: POST /tickets. The support tool calls it when a ticket is opened."""
        if (req.method, req.path) != ("POST", "/tickets"):
            return Response(404, {"error": "no_such_route"})
        try:
            ticket = Ticket.from_json(req.body)
        except (KeyError, TypeError, ValueError, AttributeError):
            return Response(400, {"error": "bad_ticket"})
        return Response(200, self.handle_ticket(ticket).to_json())

    def handle_ticket(self, ticket: Ticket) -> TicketResult:
        self.events.append("support", "ticket.received", ticket=ticket.ticket_id, order=ticket.order_id)
        order = self.orders.get_order(ticket.order_id)
        if order is None:
            return self._finish(TicketResult(ticket.ticket_id, CLOSE, "intake", "unknown_order"))
        if not _claim_fits(ticket, order):
            return self._finish(TicketResult(ticket.ticket_id, ESCALATE, "intake", "claim_mismatch"))
        decision = decide(self.facts(ticket))
        if decision.action != REFUND:
            return self._finish(TicketResult(ticket.ticket_id, decision.action, decision.rule, decision.reason))
        amount = self.workflow.amount(order, decision.plan)
        row = self.workflow.run(ticket.ticket_id, order, amount)
        if row["state"] == "done":
            return self._finish(TicketResult(ticket.ticket_id, REFUND, decision.rule, decision.reason, amount,
                                             row["refund_id"]))
        return self._finish(TicketResult(ticket.ticket_id, CLOSE, decision.rule, "refund_failed"))

    def facts(self, ticket: Ticket) -> Facts:
        """Everything the rules may look at for this ticket."""
        order = self.orders.get_order(ticket.order_id)
        customer = self.orders.get_customer(order.customer_id)
        late = 0
        if order.delivered_at is not None:
            # Measure from the ETA: it is live from the courier app, the most accurate promise we have.
            late = minutes_between(order.eta, order.delivered_at)
        return Facts(order_id=order.order_id, delivered=order.delivered_at is not None, minutes_late=late,
                     never_arrived=ticket.never_arrived, dropoff_photo=order.dropoff_photo,
                     missing=dict(ticket.missing), wrong=dict(ticket.wrong),
                     refunds_30d=customer.refunds_30d, account_flagged=customer.flagged)

    def refund_status(self, ticket_id: str) -> str | None:
        row = self.workflow.refunds.get(ticket_id)
        return None if row is None else STATUS[row["state"]]

    def resume(self) -> list[TicketResult]:
        """Finish every refund that a crash or a timeout left open. Runs at start-up and every few minutes."""
        raise NotImplementedError("part 4")

    def _finish(self, result: TicketResult) -> TicketResult:
        self.results.put(result.ticket_id, result.to_json())
        self.events.append("support", "ticket.resolved", ticket=result.ticket_id, action=result.action,
                           rule=result.rule, reason=result.reason)
        return result


def _claim_fits(ticket: Ticket, order: Order) -> bool:
    """Every item the customer names is on the order, and no more of it than was ordered."""
    claimed = Counter(ticket.missing) + Counter(ticket.wrong)
    for sku, qty in {**ticket.missing, **ticket.wrong}.items():
        line = order.line(sku)
        if line is None or qty <= 0 or claimed[sku] > line.qty:
            return False
    return True
