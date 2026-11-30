"""Statement pages: one merchant account's transfers, newest first.

Written before rowkit.pages could sort, so it sorts and slices here. The
dashboard and the CSV export both call statement_page until next_token is None.
"""
from __future__ import annotations

from rowkit.pages import Page, check_page_size, offset_of, offset_token
from rowkit.query import Query

MAX_STATEMENT_ROWS = 50_000


def statement_page(table, account: str, token: str | None = None, page_size: int = 50) -> Page:
    """One page of an account's transfers, newest first (created_at, then id, descending)."""
    check_page_size(page_size)
    start = offset_of(token)
    with Query(table).where("account", "==", account).cursor() as cur:
        rows = cur.fetch_many(MAX_STATEMENT_ROWS)
    rows.sort(key=lambda r: (r["created_at"], r["id"]), reverse=True)
    page = rows[start:start + page_size]
    more = len(rows) > start + page_size
    return Page(page, offset_token(start + page_size) if more else None)
