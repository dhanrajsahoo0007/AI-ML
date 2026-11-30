"""Kettlecart Payments, cut down: charges and refunds, in its own ledger. Another team owns it. Order-support
reaches it only over HTTP (host "payments"); the routes are in `handle`.

Idempotency: every POST /refunds carries an Idempotency-Key header. If payments has seen the key in the last
24 hours with the same body, it does not refund again: it answers 200 with the refund it made the first time.
After 24 hours a key is forgotten, as it is at the card processor behind us.

The cap: a refund is refused (422 exceeds_refundable) when it is more than what is left on the charge after every
earlier refund, whoever asked for them. Checking each request against the whole charge stopped being enough the
day partial refunds arrived.
"""
from __future__ import annotations

from decimal import Decimal

from kettle.money import ZERO, fmt, money
from kettle.net import Request, Response
from kettle.storage import Database

KEY_TTL_S = 24 * 60 * 60


class PaymentsService:
    def __init__(self, clock, events) -> None:
        self.clock, self.events = clock, events
        db = Database()
        self.charges, self.refunds, self.keys = db.table("charges"), db.table("refunds"), db.table("keys")

    # Set-up and finance read access. Not part of the HTTP API.

    def add_charge(self, payment_id: str, order_id: str, amount: Decimal) -> None:
        self.charges.put(payment_id, {"payment_id": payment_id, "order_id": order_id, "amount": fmt(amount)})

    def refunds_for(self, order_id: str) -> list[dict]:
        """Every refund for an order, oldest first, with `amount` as a Decimal."""
        return [dict(r, amount=money(r["amount"])) for r in self.refunds.rows() if r["order_id"] == order_id]

    # HTTP

    def handle(self, req: Request) -> Response:
        if req.method == "POST" and req.path == "/refunds":
            return self._create_refund(req)
        if req.method == "GET" and req.path.startswith("/charges/"):
            return self._get_charge(req.path.removeprefix("/charges/"))
        if req.method == "GET" and req.path == "/refunds":
            order_id = req.query.get("order_id")
            return Response(200, {"refunds": [r for r in self.refunds.rows() if r["order_id"] == order_id]})
        return Response(404, {"error": "no_such_route"})

    def _create_refund(self, req: Request) -> Response:
        key = req.headers.get("Idempotency-Key")
        if not key:
            return self._reject(req, 400, "missing_idempotency_key")
        try:
            amount = money(req.body["amount"])
        except (KeyError, TypeError, ValueError):
            return self._reject(req, 400, "bad_amount")
        if amount <= ZERO:
            return self._reject(req, 400, "bad_amount")
        charge = self.charges.get(str(req.body.get("payment_id")))
        if charge is None or charge["order_id"] != req.body.get("order_id"):
            return self._reject(req, 404, "charge_not_found")
        fingerprint = [charge["payment_id"], charge["order_id"], fmt(amount), req.body.get("reference")]
        seen = self.keys.get(key)
        if seen is not None and self.clock.now() - seen["at"] < KEY_TTL_S:
            if seen["fingerprint"] != fingerprint:
                return self._reject(req, 409, "key_reused")
            self.events.append("payments", "refund.replayed", refund=seen["refund_id"], key=key)
            return Response(200, {"refund": self.refunds.get(seen["refund_id"])}, {"Idempotent-Replayed": "true"})
        if amount > money(charge["amount"]) - self._refunded(charge["payment_id"]):
            return self._reject(req, 422, "exceeds_refundable")
        refund = {"refund_id": f"rf_{len(self.refunds) + 1:04d}", "payment_id": charge["payment_id"],
                  "order_id": charge["order_id"], "amount": fmt(amount), "reference": req.body.get("reference"),
                  "created_at": self.clock.now()}
        self.refunds.put(refund["refund_id"], refund)
        self.keys.put(key, {"refund_id": refund["refund_id"], "fingerprint": fingerprint, "at": self.clock.now()})
        self.events.append("payments", "refund.created", refund=refund["refund_id"], order=charge["order_id"],
                           amount=refund["amount"], key=key)
        return Response(201, {"refund": refund})

    def _get_charge(self, payment_id: str) -> Response:
        charge = self.charges.get(payment_id)
        if charge is None:
            return Response(404, {"error": "charge_not_found"})
        refunded = self._refunded(payment_id)
        return Response(200, {"charge": dict(charge, refunded=fmt(refunded),
                                             refundable=fmt(money(charge["amount"]) - refunded))})

    def _refunded(self, payment_id: str) -> Decimal:
        return sum((money(r["amount"]) for r in self.refunds.rows() if r["payment_id"] == payment_id), ZERO)

    def _reject(self, req: Request, status: int, error: str) -> Response:
        self.events.append("payments", "refund.rejected", order=req.body.get("order_id"), error=error)
        return Response(status, {"error": error})
