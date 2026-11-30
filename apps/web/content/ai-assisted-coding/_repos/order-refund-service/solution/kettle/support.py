"""Order-support: takes a ticket, decides refund, close or escalate, and pays refunds through payments."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal

from kettle.decisions import CLOSE, ESCALATE, REFUND, Facts, decide
from kettle.money import ZERO, fmt, money
from kettle.net import Request, Response
from kettle.orders import Order, OrderStore, minutes_between
from kettle.payments_client import DECLINED, SUCCEEDED, UNKNOWN
from kettle.workflow import FINAL, RefundWorkflow, refund_amount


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

    @classmethod
    def from_json(cls, body: dict) -> "TicketResult":
        amount = body.get("amount")
        return cls(body["ticket_id"], body["action"], body["rule"], body["reason"],
                   None if amount is None else money(amount), body.get("refund_id"))


class SupportService:
    def __init__(self, orders: OrderStore, db, payments, clock, events) -> None:
        self.orders, self.payments, self.clock, self.events = orders, payments, clock, events
        self.workflow = RefundWorkflow(payments, db, events, clock)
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
        """Decide a ticket and pay its refund. Safe to call again with the same ticket: a ticket is decided once,
        and a refund that was started is finished, never started a second time."""
        self.events.append("support", "ticket.received", ticket=ticket.ticket_id, order=ticket.order_id)
        row = self.workflow.refunds.get(ticket.ticket_id)
        if row is not None:
            return self._finish(self._from_row(self.workflow.finish(row)))
        earlier = self.results.get(ticket.ticket_id)
        if earlier is not None:
            return TicketResult.from_json(earlier)
        order = self.orders.get_order(ticket.order_id)
        if order is None:
            return self._finish(TicketResult(ticket.ticket_id, CLOSE, "intake", "unknown_order"))
        if not _claim_fits(ticket, order):
            return self._finish(TicketResult(ticket.ticket_id, ESCALATE, "intake", "claim_mismatch"))
        decision = decide(self.facts(ticket))
        if decision.action != REFUND:
            return self._finish(TicketResult(ticket.ticket_id, decision.action, decision.rule, decision.reason))
        charge = self.payments.get_charge(order.payment_id)   # payments knows every refund, console ones too
        if charge is None:
            return self._finish(TicketResult(ticket.ticket_id, ESCALATE, decision.rule, "payments_unavailable"))
        amount = refund_amount(order, decision.plan, charge["refundable"])
        if amount <= ZERO:
            return self._finish(TicketResult(ticket.ticket_id, CLOSE, decision.rule, "fully_refunded"))
        row = self.workflow.start(ticket.ticket_id, order, amount, decision.rule, decision.reason)
        return self._finish(self._from_row(row))

    def facts(self, ticket: Ticket) -> Facts:
        """Everything the rules may look at for this ticket."""
        order = self.orders.get_order(ticket.order_id)
        customer = self.orders.get_customer(order.customer_id)
        late = 0
        if order.delivered_at is not None:
            # Policy v3: lateness runs from the time promised at checkout, never from the live ETA.
            late = minutes_between(order.promised_at, order.delivered_at)
        return Facts(order_id=order.order_id, delivered=order.delivered_at is not None, minutes_late=late,
                     never_arrived=ticket.never_arrived, dropoff_photo=order.dropoff_photo,
                     missing=dict(ticket.missing), wrong=dict(ticket.wrong),
                     refunds_30d=customer.refunds_30d, account_flagged=customer.flagged)

    def refund_status(self, ticket_id: str) -> str | None:
        row = self.workflow.refunds.get(ticket_id)
        return None if row is None else row["state"]

    def resume(self) -> list[TicketResult]:
        """Finish every refund a crash or a timeout left open: pending (the worker died mid-call) or unknown
        (payments never gave an answer we could trust). Runs at start-up and every few minutes."""
        return [self._finish(self._from_row(self.workflow.finish(row)))
                for row in self.workflow.refunds.rows() if row["state"] not in FINAL]

    def _from_row(self, row: dict) -> TicketResult:
        amount = money(row["amount"])
        if row["state"] == SUCCEEDED:
            return TicketResult(row["ticket_id"], REFUND, row["rule"], row["reason"], amount, row["refund_id"])
        # Unknown or declined: a person takes it from here, with the key and the amount in the row.
        reason = {UNKNOWN: "refund_unknown", DECLINED: "refund_declined"}.get(row["state"], "refund_pending")
        return TicketResult(row["ticket_id"], ESCALATE, row["rule"], reason, amount, row["refund_id"])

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
