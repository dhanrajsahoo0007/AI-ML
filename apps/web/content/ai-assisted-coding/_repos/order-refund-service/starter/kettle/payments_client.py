"""Order-support's client for payments. Payments belongs to another team; we reach it only over HTTP."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from urllib.parse import urlencode

from kettle.clock import stamp
from kettle.money import fmt, money
from kettle.net import Timeout

HOST = "payments"


class PaymentsError(Exception):
    """Payments said no, or never gave a usable answer."""

    def __init__(self, status: int, code: str) -> None:
        super().__init__(f"payments: {status} {code}")
        self.status, self.code = status, code


@dataclass
class RefundRequest:
    payment_id: str
    order_id: str
    amount: Decimal
    reference: str              # the support ticket id; finance sees it next to the refund
    requested_at: float = 0.0   # set each time the request is sent; payments graphs its latency from it

    def idempotency_key(self) -> str:
        # Payments drops a request whose key it has already seen. The send time keeps apart two refunds that
        # an agent issues on the same ticket.
        return f"rf:{self.order_id}:{self.reference}:{int(self.requested_at * 1000)}"

    def body(self) -> dict:
        return {"payment_id": self.payment_id, "order_id": self.order_id, "amount": fmt(self.amount),
                "reference": self.reference}


@dataclass(frozen=True)
class Refund:
    refund_id: str
    amount: Decimal


class PaymentsClient:
    def __init__(self, network, clock, events, timeout_s: float = 2.0, max_attempts: int = 3,
                 backoff_s: tuple[float, ...] = (0.5, 1.0)) -> None:
        self.network, self.clock, self.events = network, clock, events
        self.timeout_s, self.max_attempts, self.backoff_s = timeout_s, max_attempts, backoff_s

    def create_refund(self, req: RefundRequest) -> Refund:
        """Ask payments for a refund. Retries timeouts and 503s; raises PaymentsError for anything else."""
        for attempt in range(1, self.max_attempts + 1):
            req.requested_at = self.clock.now()
            key = req.idempotency_key()
            self.events.append("support", "refund.requested", order=req.order_id, attempt=attempt, key=key)
            headers = {"Idempotency-Key": key, "X-Requested-At": stamp(req.requested_at)}
            try:
                resp = self.network.request(HOST, "POST", "/refunds", req.body(), headers, self.timeout_s)
            except Timeout:
                self._pause(attempt)
                continue
            if resp.status == 201:
                return Refund(resp.body["refund"]["refund_id"], money(resp.body["refund"]["amount"]))
            if resp.status == 503:
                self._pause(attempt)
                continue
            raise PaymentsError(resp.status, resp.body.get("error", "unexpected"))
        raise PaymentsError(0, "no_answer")

    def get_charge(self, payment_id: str) -> dict:
        """The charge and what is refunded so far. The agent dashboard shows this."""
        resp = self.network.request(HOST, "GET", f"/charges/{payment_id}", timeout=self.timeout_s)
        if resp.status != 200:
            raise PaymentsError(resp.status, resp.body.get("error", "unexpected"))
        charge = resp.body["charge"]
        return {k: money(charge[k]) for k in ("amount", "refunded", "refundable")}

    def list_refunds(self, order_id: str) -> list[dict]:
        """Every refund payments has for an order, oldest first. The agent dashboard shows these."""
        url = "/refunds?" + urlencode({"order_id": order_id})
        resp = self.network.request(HOST, "GET", url, timeout=self.timeout_s)
        if resp.status != 200:
            raise PaymentsError(resp.status, resp.body.get("error", "unexpected"))
        return [dict(r, amount=money(r["amount"])) for r in resp.body["refunds"]]

    def _pause(self, attempt: int) -> None:
        if attempt < self.max_attempts:
            self.clock.sleep(self.backoff_s[min(attempt, len(self.backoff_s)) - 1])
