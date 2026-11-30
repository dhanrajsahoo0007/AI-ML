"""Small builders so each test reads like the case it checks."""
from datetime import date
from decimal import Decimal
from pathlib import Path

from armatch.matcher import Matcher
from armatch.models import Invoice, Payment

DATA = Path(__file__).resolve().parent.parent / "data"


def invoice(invoice_id, customer_id, amount, due, balance=None, issued="2026-10-01"):
    return Invoice(
        invoice_id=invoice_id,
        customer_id=customer_id,
        issued=date.fromisoformat(issued),
        due=date.fromisoformat(due),
        amount=Decimal(amount),
        balance=Decimal(amount if balance is None else balance),
    )


def payment(payment_id, customer_id, amount, memo="", received="2026-11-23"):
    return Payment(
        payment_id=payment_id,
        customer_id=customer_id,
        received=date.fromisoformat(received),
        amount=Decimal(amount),
        memo=memo,
    )


def run(invoices, payments, tolerance="0.00"):
    return Matcher(invoices, tolerance=Decimal(tolerance)).match(payments)


def applied(result, payment_id):
    """[(invoice_id, rule, amount)] for one payment, in the order applied."""
    return [(a.invoice_id, a.rule, a.amount) for a in result.outcome(payment_id).allocations]
