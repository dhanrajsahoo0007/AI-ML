"""Shared helpers for the grader suite.

Only names from the README's "Interface the grader relies on" are used here and in every check.
"""
from __future__ import annotations

import base64
import json
import re
import threading
from decimal import Decimal

from rowkit.table import Table

COLUMNS = ("id", "account", "amount", "currency", "created_at", "status")
URL_SAFE = re.compile(r"[A-Za-z0-9_-]+")
WRITE_TIMEOUT_S = 2.0   # README: each write in the checks must finish within 2 seconds


def transfer(row_id, account="acct-a", amount="10.00", created_at=1_000, status="settled", currency="EUR") -> dict:
    return {"id": row_id, "account": account, "amount": Decimal(amount), "currency": currency,
            "created_at": created_at, "status": status}


def table_of(rows) -> Table:
    table = Table(COLUMNS)
    for row in rows:
        table.insert(dict(row))
    return table


def numbered(n: int, **fields) -> list[dict]:
    """n transfers tr-000, tr-001, ... (already in id order)."""
    return [transfer(f"tr-{i:03d}", **fields) for i in range(n)]


def ids(rows) -> list:
    return [row["id"] for row in rows]


def in_order(rows, field: str, descending: bool = False) -> list:
    """Ids in the README's order: the field, then id, both in the same direction."""
    return ids(sorted(rows, key=lambda r: (r[field], r["id"]), reverse=descending))


def v1_token(offset) -> str:
    """A token as today's paginate and statement_page issue it (README: version 1)."""
    raw = json.dumps({"offset": offset, "v": 1}, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def on_another_thread(test, write, timeout: float = WRITE_TIMEOUT_S) -> None:
    """Run a write on a second thread, the way the payouts service writes. Fails the test; never hangs."""
    errors = []

    def run():
        try:
            write()
        except BaseException as exc:   # surface it in the test, not on stderr
            errors.append(exc)

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    thread.join(timeout)
    test.assertFalse(thread.is_alive(),
                     f"a write did not finish within {timeout}s while a cursor was open: "
                     "writers must never wait for readers")
    if errors:
        raise errors[0]


def read_pages(fetch, first_token=None, between=None, max_pages: int = 500) -> list:
    """Call fetch(token) until next_token is None. between(page_number, page) runs after each page."""
    pages, token = [], first_token
    for number in range(max_pages):
        page = fetch(token)
        pages.append(page)
        if between is not None:
            between(number, page)
        token = page.next_token
        if token is None:
            return pages
    raise AssertionError(f"still paging after {max_pages} pages: next_token never became None")


def page_ids(pages) -> list:
    return [row["id"] for page in pages for row in page.rows]
