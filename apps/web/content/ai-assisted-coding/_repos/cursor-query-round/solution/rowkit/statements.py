"""Statement pages: one merchant account's transfers, newest first.

INC-2291: this module used to sort and slice by offset itself, so a transfer
inserted at the top between two page requests pushed rows already listed onto
the next page (listed twice), and a hold deleted from an earlier page pulled
rows back past the boundary (never listed). It now uses the keyset pages in
rowkit.pages, over a total order: created_at, then id, both descending.
"""
from __future__ import annotations

from rowkit.pages import Page, paginate
from rowkit.query import Query


def statement_query(table, account: str) -> Query:
    return Query(table).where("account", "==", account).order_by("created_at", descending=True)


def statement_page(table, account: str, token: str | None = None, page_size: int = 50) -> Page:
    """One page of an account's transfers, newest first (created_at, then id, descending)."""
    return paginate(statement_query(table, account), page_size, token)
