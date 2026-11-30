"""Match one bank file of payments to the invoices they pay.

Part 1 is partly written: a payment whose memo names one invoice and pays
exactly what that invoice owes is applied. Everything else is still to do;
see the README.
"""
from decimal import Decimal

from armatch.memo import find_invoice_ids
from armatch.models import MEMO, Allocation, MatchResult, Payment, PaymentOutcome
from armatch.money import ZERO


class Matcher:
    """Matches one bank file against the invoice file. Call match() once."""

    def __init__(self, invoices, tolerance: Decimal = ZERO):
        self.invoices = list(invoices)
        self.tolerance = tolerance
        self._by_id = {invoice.invoice_id: invoice for invoice in self.invoices}
        # What each invoice still owes. Starts at the file's balance and goes
        # down as this run applies payments to it.
        self._balance = {invoice.invoice_id: invoice.balance for invoice in self.invoices}

    def match(self, payments) -> MatchResult:
        outcomes = [self._match_one(payment) for payment in payments]
        return MatchResult(outcomes, self.invoices, dict(self._balance))

    def _match_one(self, payment: Payment) -> PaymentOutcome:
        ids = find_invoice_ids(payment.memo)
        if not ids:
            raise NotImplementedError("parts 2 and 3: a payment with no invoice id in its memo")
        if len(ids) > 1:
            raise NotImplementedError("part 4: one payment for several invoices")
        return self._pay_from_memo(payment, ids[0])

    def _pay_from_memo(self, payment: Payment, invoice_id: str) -> PaymentOutcome:
        invoice = self._by_id.get(invoice_id)
        if invoice is None:
            raise NotImplementedError("part 1: the memo names an invoice we do not have")
        if invoice.customer_id != payment.customer_id:
            raise NotImplementedError("part 1: the memo names another customer's invoice")
        owed = self._balance[invoice_id]
        if payment.amount != owed:
            raise NotImplementedError("part 1: the invoice is paid already, or the amount differs")
        self._balance[invoice_id] = ZERO
        allocation = Allocation(payment.payment_id, invoice_id, MEMO, payment.amount)
        return PaymentOutcome(payment, [allocation], unapplied=ZERO)
