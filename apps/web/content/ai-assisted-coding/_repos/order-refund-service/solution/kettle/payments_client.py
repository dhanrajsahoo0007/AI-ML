"""Order-support's client for payments. Payments belongs to another team; we reach it only over HTTP.

Each call makes one attempt and says which of these happened. The caller must treat them differently:
  SUCCEEDED  payments confirmed: 201 created, or 200 replaying the refund it already made for this key
  DECLINED   payments said no, for certain, and no money moved: 400, 404, 409, 422
  UNKNOWN    no answer we can trust: a timeout, a 5xx, anything unexpected. Money may have moved.
  ABSENT     (lookups only) payments answered and has no such refund
Retries, and what to do about UNKNOWN, belong to the workflow, which owns the key and the state.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal
from urllib.parse import urlencode

from kettle.money import fmt, money
from kettle.net import Timeout

HOST = "payments"
SUCCEEDED, DECLINED, UNKNOWN, ABSENT = "succeeded", "declined", "unknown", "absent"
DEFINITE_NO = (400, 404, 409, 422)


@dataclass(frozen=True)
class Outcome:
    kind: str
    refund: dict = field(default_factory=dict)   # payments' refund record, when there is one
    detail: str = ""


def refund_key(order_id: str, ticket_id: str) -> str:
    """One key per logical refund: this ticket's refund on this order. Built from the business event only, never
    from the clock or the attempt number, so every retry, re-sent ticket and resume sends the same key."""
    return f"rf:{order_id}:{ticket_id}"


class PaymentsClient:
    def __init__(self, network, clock, events, timeout_s: float = 2.0) -> None:
        self.network, self.clock, self.events = network, clock, events
        self.timeout_s = timeout_s

    def create_refund(self, payment_id: str, order_id: str, amount: Decimal, reference: str, key: str) -> Outcome:
        body = {"payment_id": payment_id, "order_id": order_id, "amount": fmt(amount), "reference": reference}
        self.events.append("support", "refund.requested", order=order_id, key=key)
        try:
            resp = self.network.request(HOST, "POST", "/refunds", body, {"Idempotency-Key": key}, self.timeout_s)
        except Timeout:
            return Outcome(UNKNOWN, detail="timeout")
        if resp.status in (200, 201):   # 200: payments replaying the refund it made the first time
            return Outcome(SUCCEEDED, resp.body["refund"])
        if resp.status in DEFINITE_NO:
            return Outcome(DECLINED, detail=resp.body.get("error", str(resp.status)))
        if resp.status == 503:          # payments did not handle it; sending the same key again is safe
            return Outcome(UNKNOWN, detail="unavailable")
        return Outcome(UNKNOWN, detail=f"status {resp.status}")   # a 500 may come after the refund was made

    def find_refund(self, order_id: str, reference: str) -> Outcome:
        """Has payments already made this ticket's refund? Keys expire after 24 hours; refunds do not."""
        url = "/refunds?" + urlencode({"order_id": order_id})
        try:
            resp = self.network.request(HOST, "GET", url, timeout=self.timeout_s)
        except Timeout:
            return Outcome(UNKNOWN, detail="lookup timeout")
        if resp.status != 200:
            return Outcome(UNKNOWN, detail=f"lookup status {resp.status}")
        mine = [r for r in resp.body["refunds"] if r["reference"] == reference]
        return Outcome(SUCCEEDED, mine[0]) if mine else Outcome(ABSENT)

    def get_charge(self, payment_id: str) -> dict | None:
        """The charge and what is refunded so far, or None if payments gave no usable answer."""
        try:
            resp = self.network.request(HOST, "GET", f"/charges/{payment_id}", timeout=self.timeout_s)
        except Timeout:
            return None
        if resp.status != 200:
            return None
        charge = resp.body["charge"]
        return {k: money(charge[k]) for k in ("amount", "refunded", "refundable")}
