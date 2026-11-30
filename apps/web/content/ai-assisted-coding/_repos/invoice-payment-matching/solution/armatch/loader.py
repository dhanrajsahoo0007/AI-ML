"""Read the two input files.

invoices.csv comes from billing, one row per invoice, in the order issued:

    invoice_id,customer_id,issued,due,amount,balance
    INV-48213,LANTERN,2026-10-13,2026-11-12,1347.60,1347.60

`balance` is what was still owed when billing exported the file. 0.00 means
paid; less than `amount` means part paid.

payments.jsonl comes from the bank, one JSON object per line, in the order the
bank received the money:

    {"payment_id": "BK-1123-01", "customer_id": "LANTERN",
     "received": "2026-11-23", "amount": 1347.60, "memo": "INV-48213"}

Every problem is reported as a DataError with the 1-based line in the file.
"""
import csv
import json
from datetime import date
from decimal import Decimal
from pathlib import Path

from armatch.models import Invoice, Payment
from armatch.money import ZERO, parse_money

INVOICE_COLUMNS = ["invoice_id", "customer_id", "issued", "due", "amount", "balance"]


class DataError(ValueError):
    def __init__(self, source: str, line: int, problem: str):
        super().__init__(f"{source} line {line}: {problem}")
        self.source = source
        self.line = line


def read_invoices(lines, source: str = "invoices.csv") -> list[Invoice]:
    rows = csv.reader(lines)
    header = next(rows, None)
    if header != INVOICE_COLUMNS:
        raise DataError(source, 1, "expected the columns " + ",".join(INVOICE_COLUMNS))
    invoices: list[Invoice] = []
    seen: set[str] = set()
    for row in rows:
        line = rows.line_num
        if not row:
            continue
        if len(row) != len(INVOICE_COLUMNS):
            raise DataError(source, line, f"expected {len(INVOICE_COLUMNS)} fields, got {len(row)}")
        values = dict(zip(INVOICE_COLUMNS, (value.strip() for value in row)))
        try:
            invoice = Invoice(
                invoice_id=values["invoice_id"],
                customer_id=values["customer_id"],
                issued=date.fromisoformat(values["issued"]),
                due=date.fromisoformat(values["due"]),
                amount=parse_money(values["amount"]),
                balance=parse_money(values["balance"]),
            )
        except ValueError as exc:
            raise DataError(source, line, str(exc)) from None
        if not invoice.invoice_id or not invoice.customer_id:
            raise DataError(source, line, "invoice_id and customer_id are required")
        if invoice.balance > invoice.amount:
            raise DataError(source, line, "balance is more than the invoice amount")
        if invoice.due < invoice.issued:
            raise DataError(source, line, "due date is before the issue date")
        if invoice.invoice_id in seen:
            raise DataError(source, line, f"{invoice.invoice_id} appears twice")
        seen.add(invoice.invoice_id)
        invoices.append(invoice)
    return invoices


def read_payments(lines, source: str = "payments.jsonl") -> list[Payment]:
    payments: list[Payment] = []
    seen: set[str] = set()
    for line, text in enumerate(lines, start=1):
        if not text.strip():
            continue
        try:
            # parse_float=Decimal: a JSON number such as 1347.60 must never
            # pass through a binary float on its way to us.
            record = json.loads(text, parse_float=Decimal)
        except json.JSONDecodeError as exc:
            raise DataError(source, line, f"not valid JSON ({exc.msg})") from None
        if not isinstance(record, dict):
            raise DataError(source, line, "expected one JSON object per line")
        try:
            payment = Payment(
                payment_id=_required(record, "payment_id"),
                customer_id=_required(record, "customer_id"),
                received=date.fromisoformat(_required(record, "received")),
                amount=_payment_amount(record.get("amount")),
                memo=str(record.get("memo") or ""),
            )
        except ValueError as exc:
            raise DataError(source, line, str(exc)) from None
        if payment.payment_id in seen:
            raise DataError(source, line, f"{payment.payment_id} appears twice")
        seen.add(payment.payment_id)
        payments.append(payment)
    return payments


def load_invoices(path) -> list[Invoice]:
    with open(path, encoding="utf-8", newline="") as handle:
        return read_invoices(handle, source=Path(path).name)


def load_payments(path) -> list[Payment]:
    with open(path, encoding="utf-8") as handle:
        return read_payments(handle, source=Path(path).name)


def _required(record: dict, key: str) -> str:
    value = record.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{key} is required")
    return value.strip()


def _payment_amount(value) -> Decimal:
    """The bank sends amounts as JSON numbers. Exports from before 2025 quoted them.

    Numbers arrive as Decimal (see read_payments) or int. Both go through the
    same check as the invoice file: whole cents, no sign.
    """
    if isinstance(value, bool) or not isinstance(value, (str, int, Decimal)):
        raise ValueError(f"amount must be a number, got {value!r}")
    amount = parse_money(str(value))
    if amount <= ZERO:
        raise ValueError(f"amount must be more than zero, got {value!r}")
    return amount
