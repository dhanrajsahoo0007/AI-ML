"""The records armatch reads and writes.

Every amount is a Decimal (see money.py). Invoices and payments are frozen:
they are what billing and the bank told us, and the matcher never edits them.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from armatch.money import ZERO

# The rule that applied money to an invoice.
MEMO = "memo"              # the memo names the invoice
EXACT = "exact"            # no id; the customer owes exactly this amount on it
TOLERANCE = "tolerance"    # no id; within the run's tolerance of what it owes

# Why nothing from a payment was applied.
UNKNOWN_INVOICE = "unknown_invoice"
CUSTOMER_MISMATCH = "customer_mismatch"
ALREADY_PAID = "already_paid"
NO_MATCH = "no_match"

# Extra reasons used only in the unmatched report.
UNAPPLIED = "unapplied"    # part of a payment was applied, the rest was not
OPEN = "open"              # nothing has been paid on the invoice yet
PART_PAID = "part_paid"    # something has been paid on it, not everything


@dataclass(frozen=True)
class Invoice:
    invoice_id: str
    customer_id: str
    issued: date
    due: date
    amount: Decimal     # the invoice total
    balance: Decimal    # still owed when billing exported the file; 0.00 means paid


@dataclass(frozen=True)
class Payment:
    payment_id: str
    customer_id: str    # whose virtual account the money arrived in
    received: date
    amount: Decimal
    memo: str = ""      # typed by the customer in their bank's app


@dataclass(frozen=True)
class Allocation:
    """Money from one payment applied to one invoice."""

    payment_id: str
    invoice_id: str
    rule: str
    amount: Decimal


@dataclass
class PaymentOutcome:
    """What happened to one payment."""

    payment: Payment
    allocations: list[Allocation] = field(default_factory=list)
    unapplied: Decimal = ZERO
    reason: str | None = None   # set only when nothing was applied

    @property
    def applied(self) -> Decimal:
        return sum((allocation.amount for allocation in self.allocations), ZERO)


@dataclass
class MatchResult:
    outcomes: list[PaymentOutcome]   # one per payment, in bank-file order
    invoices: list[Invoice]          # in invoice-file order
    balances: dict[str, Decimal]     # invoice id -> still owed after the run

    def outcome(self, payment_id: str) -> PaymentOutcome:
        for outcome in self.outcomes:
            if outcome.payment.payment_id == payment_id:
                return outcome
        raise KeyError(payment_id)

    def still_open(self) -> list[tuple[Invoice, Decimal]]:
        """Invoices that still owe money after the run, with what each owes, in invoice-file order."""
        return [(invoice, self.balances[invoice.invoice_id]) for invoice in self.invoices
                if self.balances[invoice.invoice_id] > ZERO]
