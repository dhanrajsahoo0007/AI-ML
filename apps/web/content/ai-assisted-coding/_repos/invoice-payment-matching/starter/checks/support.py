"""Builders for the grader suite. Uses only the names in the README's interface section."""
import random
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from armatch.matcher import Matcher
from armatch.models import Invoice, Payment

DATA = Path(__file__).resolve().parent.parent / "data"
ZERO = Decimal("0.00")
RULES = {"memo", "exact", "tolerance"}
REASONS = {"unknown_invoice", "customer_mismatch", "already_paid", "no_match"}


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


def random_books(rng: random.Random, n_invoices=8, n_payments=8):
    """A small random invoice file and bank file where the rules compete.

    Two customers, a handful of amounts close to each other, due dates spread
    over three weeks, some invoices part paid or paid, and memos that name a
    real invoice, another customer's, an unknown one, or several.
    """
    customers = ["ASH", "BIRCH"]
    pool = ["100.00", "101.50", "102.00", "98.75", "250.00", "40.10"]
    first_due = date(2026, 11, 2)
    invoices = []
    for n in range(n_invoices):
        amount = Decimal(rng.choice(pool))
        roll = rng.random()
        balance = amount if roll < 0.75 else (ZERO if roll < 0.85 else amount - Decimal("40.00"))
        due = first_due + timedelta(days=rng.randrange(21))
        invoices.append(Invoice(
            invoice_id=f"INV-{99995 + n}", customer_id=rng.choice(customers),
            issued=due - timedelta(days=14), due=due, amount=amount, balance=max(balance, ZERO),
        ))
    payments = []
    for n in range(n_payments):
        customer = rng.choice(customers)
        roll = rng.random()
        if roll < 0.25:
            memo = rng.choice(invoices).invoice_id
        elif roll < 0.32:
            memo = f"INV-{rng.choice(invoices).invoice_id[4:]} and {rng.choice(invoices).invoice_id}"
        elif roll < 0.36:
            memo = "INV-77777"
        else:
            memo = rng.choice(["", "thanks", "PO 4411"])
        amount = Decimal(rng.choice(pool)) + Decimal(rng.choice(["0.00", "0.00", "0.50", "-1.00", "1.25", "-2.50"]))
        payments.append(Payment(
            payment_id=f"BK-{n:03d}", customer_id=customer, received=date(2026, 11, 23),
            amount=amount, memo=memo,
        ))
    return invoices, payments
