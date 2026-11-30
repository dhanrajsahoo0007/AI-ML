"""Records. All frozen: an entry is written once and never edited."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

DEPOSIT, PAYMENT, REVERSAL = "deposit", "payment", "reversal"
PENDING, ACCEPTED, DECLINED = "pending", "accepted", "declined"


@dataclass(frozen=True)
class Entry:
    """One line in one user's history. `amount` is signed: positive for money in, negative for money out."""

    user: str
    kind: str
    amount: Decimal
    counterparty: str | None
    note: str | None
    payment_id: str | None
    at: datetime


@dataclass(frozen=True)
class Payment:
    id: str
    sender: str
    recipient: str
    amount: Decimal
    note: str | None
    at: datetime


@dataclass(frozen=True)
class PaymentRequest:
    id: str
    requester: str
    payer: str
    amount: Decimal
    note: str | None
    status: str = PENDING
    payment_id: str | None = None
