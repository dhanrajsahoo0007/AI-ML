"""Pages over a query, for the API. A page token tells paginate where to go on.

Keyset pages: a token names the last row a page returned (rowkit.tokens), not
how many rows came before it, so writes between page requests cannot shift the
next page. Version 1 (offset) tokens that clients still hold work for one page.
"""
from __future__ import annotations

from typing import NamedTuple

from rowkit.errors import QueryError
from rowkit.tokens import decode_token, encode_token   # noqa: F401  (callers import them from here)


class Page(NamedTuple):
    rows: list
    next_token: str | None


def check_page_size(page_size) -> None:
    if not isinstance(page_size, int) or isinstance(page_size, bool) or page_size < 1:
        raise QueryError(f"page_size must be an int of 1 or more, got {page_size!r}")


def paginate(query, page_size: int, token: str | None = None) -> Page:
    """One page of the query's rows, in the query's order.

    Pass the page's next_token back to get the following page. next_token is
    None exactly when no rows are left. page_size replaces any limit on the query.
    """
    check_page_size(page_size)
    with query.limit(page_size + 1).cursor(resume=token) as cur:
        rows = cur.fetch_many(page_size)
        more = cur.peek() is not None
        next_token = cur.resume_token() if more else None
    return Page(rows, next_token)
