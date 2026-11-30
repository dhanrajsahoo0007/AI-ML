"""CSV export of an account's statement: the file merchants download from the dashboard.

The export asks for one statement page at a time, 50 rows a page, until
next_token is None, and writes each row as it arrives. Amounts are written as
stored, with two decimals, never through a float.
"""
from __future__ import annotations

import csv
from decimal import Decimal

from rowkit.statements import statement_page

HEADER = ["id", "created_at", "amount", "currency", "status"]
EXPORT_PAGE_SIZE = 50


def money(amount: Decimal) -> str:
    return str(amount.quantize(Decimal("0.01")))


def export_statement(table, account: str, out, page_size: int = EXPORT_PAGE_SIZE, on_page=None) -> int:
    """Write the account's statement to out, a text file, as CSV. Returns the number of rows written.

    on_page(page_number, page) runs after each page; the dashboard uses it for
    the progress bar.
    """
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(HEADER)
    written, token, number = 0, None, 0
    while True:
        page = statement_page(table, account, token, page_size)
        for row in page.rows:
            writer.writerow([row["id"], row["created_at"], money(row["amount"]), row["currency"], row["status"]])
            written += 1
        if on_page is not None:
            on_page(number, page)
        number += 1
        token = page.next_token
        if token is None:
            return written
