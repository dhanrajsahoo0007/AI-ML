"""Find our invoice ids in a payment memo.

Customers type the memo themselves in their bank's app, so it is messy. All of
these name invoice INV-48213:

    "INV-48213"   "inv 48213"   "Inv#48213"   "INV48213"   "invoice: 48213"
    "Invoice #48213"   "paid inv-48213 thanks"

One memo may name several invoices: "INV-48213/INV-48214".

An id needs the INV prefix. A bare number is not an id: customers also write
their own purchase order numbers ("PO 55120"), and guessing would apply money
to the wrong invoice. Billing numbers invoices with at least five digits, zero
padded (INV-00412, INV-48213). Numbers passed INV-99999 in October 2026, so new
invoices have six digits: INV-100001.
"""
import re

_INVOICE_ID = re.compile(r"\binv(?:oice)?\s*[#:-]?\s*(\d{5,})\b", re.IGNORECASE)


def find_invoice_ids(memo: str) -> list[str]:
    """Every invoice id in the memo as "INV-<number>", in the order written, each once."""
    found: list[str] = []
    for match in _INVOICE_ID.finditer(memo or ""):
        invoice_id = f"INV-{match.group(1)}"
        if invoice_id not in found:
            found.append(invoice_id)
    return found
