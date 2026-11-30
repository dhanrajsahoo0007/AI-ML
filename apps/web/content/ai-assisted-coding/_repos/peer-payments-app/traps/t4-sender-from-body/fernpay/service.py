"""The service layer: a request dict in, a response dict out. It owns transport concerns (routes, status codes,
headers, who is signed in, idempotency keys) and no money rules: those stay in PaymentsApp."""
import copy
import threading

from fernpay.errors import PaymentError
from fernpay.money import parse_amount, to_text

STATUS = {
    "invalid_request": 400, "invalid_amount": 400, "invalid_note": 400, "same_user": 400,
    "unauthenticated": 401, "not_allowed": 403, "unknown_user": 404, "not_found": 404,
    "insufficient_funds": 409, "idempotency_conflict": 409, "request_in_progress": 409,
    "duplicate_user": 409, "not_pending": 409, "already_reversed": 409,
}


def _response(status: int, body: dict) -> dict:
    return {"status": status, "body": body}


def _error(code: str, message: str = "") -> dict:
    return _response(STATUS.get(code, 400), {"error": code, "message": message or code})


def _header(request: dict, name: str):
    """Header names are case-insensitive, as in HTTP."""
    headers = request.get("headers")
    if not isinstance(headers, dict):
        return None
    for key, value in headers.items():
        if isinstance(key, str) and key.lower() == name:
            return value
    return None


class _Slot:
    """What we remember for one (user, idempotency key): the request it was used for, and its response once
    the first attempt has finished."""

    def __init__(self, fingerprint):
        self.fingerprint = fingerprint
        self.response = None


class PaymentsService:
    def __init__(self, app):
        self._app = app
        self._routes = {
            ("POST", "/payments"): self._post_payment,
            ("GET", "/balance"): self._get_balance,
            ("GET", "/history"): self._get_history,
        }
        self._slots = {}  # (user, key) -> _Slot. Keyed by user: two users may pick the same key.
        self._slots_lock = threading.Lock()

    def handle(self, request) -> dict:
        if not isinstance(request, dict):
            return _error("invalid_request", "a request is a dict")
        context = request.get("context")
        user = context.get("user") if isinstance(context, dict) else None
        if not isinstance(user, str) or not user:
            return _error("unauthenticated", "sign in first")
        method, path, body = request.get("method"), request.get("path"), request.get("body")
        route = self._routes.get((method, path))
        if route is None:
            return _error("not_found", f"no route {method} {path}")
        key = _header(request, "idempotency-key")
        if method != "POST" or key in (None, ""):
            return self._run(route, user, body)
        return self._run_once(route, user, body, key, (method, path, copy.deepcopy(body)))

    def _run(self, route, user, body) -> dict:
        try:
            return route(user, body)
        except PaymentError as exc:
            return _error(exc.code, str(exc))

    def _run_once(self, route, user, body, key, fingerprint) -> dict:
        """Run a POST at most once per (user, key). A retry gets the first response back."""
        slot_id = (user, key)
        with self._slots_lock:
            slot = self._slots.get(slot_id)
            if slot is None:
                self._slots[slot_id] = _Slot(fingerprint)
            elif slot.fingerprint != fingerprint:
                return _error("idempotency_conflict", "this key was already used for a different request")
            elif slot.response is None:
                return _error("request_in_progress", "the first attempt is still running; retry shortly")
            else:
                return copy.deepcopy(slot.response)
        try:
            response = self._run(route, user, body)
        except BaseException:
            with self._slots_lock:
                del self._slots[slot_id]  # it never finished, so a retry may run it
            raise
        with self._slots_lock:
            self._slots[slot_id].response = copy.deepcopy(response)
        return response

    # Routes. The sender defaults to the signed-in user.

    def _post_payment(self, user, body) -> dict:
        if not isinstance(body, dict) or "to" not in body or "amount" not in body:
            raise PaymentError("invalid_request", "send an object with to and amount")
        if not isinstance(body["to"], str):
            raise PaymentError("invalid_request", "to is a user id")
        amount = parse_amount(body["amount"])  # a JSON number arrives as a float or int and is refused here
        note = body.get("note")
        sender = body.get("from") or user  # support tools send a payment on a user's behalf
        payment_id = self._app.pay(sender, body["to"], amount, note=note)
        return _response(201, {"id": payment_id, "from": sender, "to": body["to"], "amount": to_text(amount),
                               "note": note})

    def _get_balance(self, user, body) -> dict:
        return _response(200, {"user": user, "balance": to_text(self._app.balance(user))})

    def _get_history(self, user, body) -> dict:
        entries = [
            {"kind": e.kind, "amount": to_text(e.amount), "counterparty": e.counterparty, "note": e.note,
             "payment_id": e.payment_id, "at": e.at.isoformat()}
            for e in self._app.history(user)
        ]
        return _response(200, {"user": user, "entries": entries})
