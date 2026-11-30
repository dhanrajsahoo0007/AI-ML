"""Pages over a query, for the API. A page token tells paginate where to go on.

Tokens travel in query strings, so they are URL-safe base64 without "="
padding. Today a token holds an offset into the result (version 1).
"""
from __future__ import annotations

import base64
import binascii
import json
from typing import NamedTuple

from rowkit.errors import InvalidTokenError, QueryError


class Page(NamedTuple):
    rows: list
    next_token: str | None


def encode_token(state: dict) -> str:
    """A dict of plain JSON values as a URL-safe token."""
    raw = json.dumps(state, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def decode_token(token: str) -> dict:
    """The dict inside a token. Raises InvalidTokenError for anything else."""
    if not isinstance(token, str) or not token:
        raise InvalidTokenError("empty or non-text page token")
    try:
        raw = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))
        state = json.loads(raw)
    except (ValueError, binascii.Error) as exc:   # bad base64, bad UTF-8, bad JSON
        raise InvalidTokenError("unreadable page token") from exc
    if not isinstance(state, dict):
        raise InvalidTokenError("page token does not hold an object")
    return state


def check_page_size(page_size) -> None:
    if not isinstance(page_size, int) or isinstance(page_size, bool) or page_size < 1:
        raise QueryError(f"page_size must be an int of 1 or more, got {page_size!r}")


def offset_of(token: str | None) -> int:
    """Where a version 1 token says the next page starts."""
    if token is None:
        return 0
    return int(decode_token(token).get("offset", 0))


def offset_token(offset: int) -> str:
    return encode_token({"v": 1, "offset": offset})


def paginate(query, page_size: int, token: str | None = None) -> Page:
    """One page of the query's rows, in id order.

    Pass the page's next_token back to get the following page. next_token is
    None on the last page.
    """
    check_page_size(page_size)
    start = offset_of(token)
    with query.cursor() as cur:
        rows = cur.fetch_many(start + page_size + 1)
    page = rows[start:start + page_size]
    more = len(rows) > start + page_size
    return Page(page, offset_token(start + page_size) if more else None)
