"""Match one bank file of payments to the invoices they pay.

Three rules, strongest evidence first:

    memo       the memo names our invoice, or several
    exact      no id: the payer owes exactly this amount on an open invoice
    tolerance  no id: the payer owes within +/- tolerance of this amount

Each rule runs over the whole bank file, in file order, before the next rule
starts. So a weaker rule never takes an invoice that a stronger rule gives to
a later payment in the same file.

Every rule applies what was paid, up to what the invoice still owes. A short
payment leaves the rest open on the invoice; an over-payment leaves the extra
unapplied on the payment. Nothing is written off: every cent of every payment
ends up applied or unapplied.
"""
from decimal import Decimal

from armatch.memo import find_invoice_ids
from armatch.models import (
    ALREADY_PAID,
    CUSTOMER_MISMATCH,
    EXACT,
    MEMO,
    NO_MATCH,
    TOLERANCE,
    UNKNOWN_INVOICE,
    Allocation,
    Invoice,
    MatchResult,
    PaymentOutcome,
)
from armatch.money import ZERO


class Matcher:
    """Matches one bank file against the invoice file. Call match() once."""

    def __init__(self, invoices, tolerance: Decimal = ZERO):
        if tolerance < ZERO:
            raise ValueError("tolerance cannot be negative")
        self.invoices = list(invoices)
        self.tolerance = tolerance
        self._by_id = {invoice.invoice_id: invoice for invoice in self.invoices}
        # What each invoice still owes. Starts at the file's balance and goes
        # down as this run applies payments to it.
        self._balance = {invoice.invoice_id: invoice.balance for invoice in self.invoices}
        self._file_position = {invoice.invoice_id: n for n, invoice in enumerate(self.invoices)}
        self._by_customer: dict[str, list[Invoice]] = {}
        for invoice in self.invoices:
            self._by_customer.setdefault(invoice.customer_id, []).append(invoice)

    def match(self, payments) -> MatchResult:
        outcomes = [PaymentOutcome(payment, unapplied=payment.amount) for payment in payments]

        no_id = []
        for outcome in outcomes:                                   # rule 1: memo
            ids = find_invoice_ids(outcome.payment.memo)
            if ids:
                self._pay_from_memo(outcome, ids)
            else:
                no_id.append(outcome)

        # Exact is tolerance with a difference of zero, so one pass does both.
        no_id = [o for o in no_id if not self._pay_by_amount(o, TOLERANCE, self.tolerance)]

        for outcome in no_id:
            outcome.reason = NO_MATCH
        return MatchResult(outcomes, self.invoices, dict(self._balance))

    def _pay_from_memo(self, outcome: PaymentOutcome, ids: list[str]) -> None:
        """Pay the invoices the memo names, earliest due first. One bad id: pay nothing."""
        named = []
        for invoice_id in ids:
            invoice = self._by_id.get(invoice_id)
            if invoice is None:
                outcome.reason = UNKNOWN_INVOICE
            elif invoice.customer_id != outcome.payment.customer_id:
                outcome.reason = CUSTOMER_MISMATCH
            elif self._balance[invoice_id] == ZERO:
                outcome.reason = ALREADY_PAID
            else:
                named.append(invoice)
                continue
            return
        for invoice in sorted(named, key=self._due_first):
            if outcome.unapplied == ZERO:
                break
            self._apply(outcome, invoice, MEMO)

    def _pay_by_amount(self, outcome: PaymentOutcome, rule: str, band: Decimal) -> bool:
        """Apply the payment to the payer's earliest-due open invoice within `band`."""
        amount = outcome.payment.amount
        fits = [invoice for invoice, owed in self._open_invoices(outcome.payment.customer_id)
                if abs(owed - amount) <= band]
        if not fits:
            return False
        chosen = min(fits, key=self._due_first)
        if self._balance[chosen.invoice_id] == amount:
            rule = EXACT
        self._apply(outcome, chosen, rule)
        return True

    def _open_invoices(self, customer_id: str):
        """The customer's invoices that still owe money, with what each owes now."""
        for invoice in self._by_customer.get(customer_id, ()):
            owed = self._balance[invoice.invoice_id]
            if owed > ZERO:
                yield invoice, owed

    def _due_first(self, invoice: Invoice):
        return invoice.due, self._file_position[invoice.invoice_id]

    def _apply(self, outcome: PaymentOutcome, invoice: Invoice, rule: str) -> None:
        owed = self._balance[invoice.invoice_id]
        amount = min(outcome.unapplied, owed)
        self._balance[invoice.invoice_id] = owed - amount
        outcome.unapplied -= amount
        outcome.allocations.append(Allocation(outcome.payment.payment_id, invoice.invoice_id, rule, amount))
