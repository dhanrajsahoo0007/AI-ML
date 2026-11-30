"""The core: users, deposits, payments and history (part 2), requests and reversals (part 4).

Every public method validates its input first, then takes one re-entrant lock and does its checks and its
writes inside it. A balance check and the debit it allows are never separated, so two payments from one
sender cannot both pass the check. Everything that can fail happens before the first write.
"""
from __future__ import annotations

import threading
from dataclasses import replace
from decimal import Decimal

from fernpay.clock import SystemClock
from fernpay.errors import (ALREADY_REVERSED, DUPLICATE_USER, INSUFFICIENT_FUNDS, NOT_ALLOWED, NOT_FOUND,
                            NOT_PENDING, SAME_USER, UNKNOWN_USER, PaymentError)
from fernpay.models import ACCEPTED, DECLINED, DEPOSIT, PAYMENT, PENDING, Entry, Payment, PaymentRequest
from fernpay.money import parse_amount, parse_note
from fernpay.store import MemoryStore


class PaymentsApp:
    def __init__(self, clock=None):
        self._clock = clock if clock is not None else SystemClock()
        self._store = MemoryStore()
        self._lock = threading.RLock()

    # Users, balances, history

    def create_user(self, user_id: str) -> None:
        if not isinstance(user_id, str) or not user_id:
            raise ValueError("a user id is a non-empty string")
        with self._lock:
            if self._store.has_user(user_id):
                raise PaymentError(DUPLICATE_USER, f"{user_id} already exists")
            self._store.add_user(user_id)

    def balance(self, user_id: str) -> Decimal:
        with self._lock:
            self._require_user(user_id)
            return self._store.balance(user_id)

    def history(self, user_id: str) -> list:
        with self._lock:
            self._require_user(user_id)
            return self._store.entries_newest_first(user_id)

    # Money in, and money between users

    def deposit(self, user_id: str, amount) -> None:
        amount = parse_amount(amount)
        with self._lock:
            self._require_user(user_id)
            at = self._clock.now()
            self._store.append(Entry(user_id, DEPOSIT, amount, None, None, None, at))

    def pay(self, sender: str, recipient: str, amount, note=None) -> str:
        amount, note = parse_amount(amount), parse_note(note)
        with self._lock:
            self._require_pair(sender, recipient)
            return self._move(sender, recipient, amount, kind=PAYMENT, note=note)

    # Part 4: requests and reversals

    def request_payment(self, requester: str, payer: str, amount, note=None) -> str:
        amount, note = parse_amount(amount), parse_note(note)
        with self._lock:
            self._require_pair(requester, payer)
            request = PaymentRequest(self._store.next_id("req"), requester, payer, amount, note)
            self._store.save_request(request)
            return request.id

    def respond(self, request_id: str, user_id: str, accept: bool) -> str | None:
        with self._lock:
            request = self._store.request(request_id)
            if request is None:
                raise PaymentError(NOT_FOUND, f"no request {request_id}")
            if user_id != request.payer:
                raise PaymentError(NOT_ALLOWED, "only the payer can answer a request")
            if request.status != PENDING:
                raise PaymentError(NOT_PENDING, f"request {request_id} is already {request.status}")
            if not accept:
                self._store.save_request(replace(request, status=DECLINED))
                return None
            # If the payer is short, _move raises and the request stays pending.
            payment_id = self._move(request.payer, request.requester, request.amount, kind=PAYMENT,
                                    note=request.note)
            self._store.save_request(replace(request, status=ACCEPTED, payment_id=payment_id))
            return payment_id

    def reverse(self, payment_id: str, user_id: str) -> None:
        """The recipient sends a payment back. The payment is undone, as if it had never happened."""
        with self._lock:
            payment = self._store.payment(payment_id)
            if payment is None:
                raise PaymentError(NOT_FOUND, f"no payment {payment_id}")
            if user_id != payment.recipient:
                raise PaymentError(NOT_ALLOWED, "only the recipient can reverse a payment")
            if self._store.is_reversed(payment_id):
                raise PaymentError(ALREADY_REVERSED, f"payment {payment_id} was already reversed")
            if self._store.balance(payment.recipient) < payment.amount:
                raise PaymentError(INSUFFICIENT_FUNDS, f"{payment.recipient} no longer has {payment.amount}")
            self._store.remove_entries(payment_id)
            self._store.mark_reversed(payment_id)

    # Helpers. Callers hold the lock.

    def _require_user(self, user_id) -> None:
        if not isinstance(user_id, str) or not self._store.has_user(user_id):
            raise PaymentError(UNKNOWN_USER, f"no user {user_id!r}")

    def _require_pair(self, first, second) -> None:
        self._require_user(first)
        self._require_user(second)
        if first == second:
            raise PaymentError(SAME_USER, "both sides are the same user")

    def _move(self, payer, payee, amount, *, kind, note, payment_id=None) -> str:
        """Move money between two existing users: two entries, written together. A new payment gets a new id;
        a reversal passes the id of the payment it reverses."""
        if self._store.balance(payer) < amount:
            raise PaymentError(INSUFFICIENT_FUNDS, f"{payer} has {self._store.balance(payer)}, needs {amount}")
        at = self._clock.now()
        if payment_id is None:
            payment_id = self._store.next_id("pay")
            self._store.add_payment(Payment(payment_id, payer, payee, amount, note, at))
        self._store.append(
            Entry(payer, kind, -amount, payee, note, payment_id, at),
            Entry(payee, kind, amount, payer, note, payment_id, at),
        )
        return payment_id
