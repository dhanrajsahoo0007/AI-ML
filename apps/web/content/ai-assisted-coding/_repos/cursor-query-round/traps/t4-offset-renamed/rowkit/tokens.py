"""Page and resume tokens: one codec for paginate, statement_page and Cursor.resume_token.

A token is the URL-safe base64, without "=" padding, of a small JSON object.

- Version 1, issued before keyset pages: {"v": 1, "offset": n}. Still accepted
  for one page: it resumes at its offset in the query's order.
- Version 2: {"v": 2, "q": <query fingerprint>, "after": <sort key or null>}.
  It names the last row returned, by its sort key, so rows written before that
  point cannot shift the next page. A deleted row still has a place in the
  order, so deleting the last row returned changes nothing either.

A token never decides what a query matches: the caller's query does. The
fingerprint turns a token from another query into an InvalidTokenError.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import json
from decimal import Decimal, InvalidOperation

from rowkit.errors import InvalidTokenError


def encode_token(state: dict) -> str:
    raw = json.dumps(state, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def decode_token(token) -> dict:
    if not isinstance(token, str) or not token:
        raise InvalidTokenError("empty or non-text token")
    try:
        state = json.loads(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
    except (ValueError, binascii.Error) as exc:   # bad base64, bad UTF-8, bad JSON
        raise InvalidTokenError("unreadable token") from exc
    if not isinstance(state, dict):
        raise InvalidTokenError("token does not hold an object")
    return state


def fingerprint(query) -> str:
    """Names the query's filters (in any order) and its order."""
    conditions = sorted(repr(tuple(condition)) for condition in query.describe())
    spec = repr((conditions, query.key_fields, query.descending))
    return hashlib.sha256(spec.encode("utf-8")).hexdigest()[:16]


def _typed(value) -> list:
    if isinstance(value, Decimal):
        return ["d", str(value)]
    if isinstance(value, int) and not isinstance(value, bool):
        return ["i", value]
    if isinstance(value, str):
        return ["s", value]
    raise InvalidTokenError(f"a {type(value).__name__} sort value cannot go in a token")


def _untyped(item):
    if isinstance(item, list) and len(item) == 2:
        kind, raw = item
        if kind == "s" and isinstance(raw, str):
            return raw
        if kind == "i" and isinstance(raw, int) and not isinstance(raw, bool):
            return raw
        if kind == "d" and isinstance(raw, str):
            try:
                value = Decimal(raw)
            except InvalidOperation:
                value = None
            if value is not None and value.is_finite():
                return value
    raise InvalidTokenError("token holds a sort value this library did not write")


def token_after(query, key) -> str:
    """A version 2 token for the place right after key (None: before the first row).

    Stores the row's position, so resuming is one slice instead of a key comparison per row.
    """
    if key is None:
        position = 0
    elif query.descending:
        position = sum(1 for row in query.rows() if query.sort_key(row) >= key)
    else:
        position = sum(1 for row in query.rows() if query.sort_key(row) <= key)
    return encode_token({"v": 2, "q": fingerprint(query), "position": position})


class Start:
    """No token: start at the first row."""

    def apply(self, rows, query):
        return rows


class Offset:
    """A version 1 token: skip n rows of the query's order."""

    def __init__(self, n: int):
        self.n = n

    def apply(self, rows, query):
        return rows[self.n:]


class After:
    """A version 2 token: every row whose sort key comes after this one."""

    def __init__(self, key: tuple):
        self.key = key

    def apply(self, rows, query):
        try:
            if query.descending:
                return [row for row in rows if query.sort_key(row) < self.key]
            return [row for row in rows if query.sort_key(row) > self.key]
        except (TypeError, ArithmeticError) as exc:
            raise InvalidTokenError("token does not fit this query's order") from exc


START = Start()


def read_token(token, query):
    """Where a cursor for query should start, from a token. Raises InvalidTokenError."""
    state = decode_token(token)
    version = state.get("v")
    if version == 1:
        offset = state.get("offset")
        if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
            raise InvalidTokenError("version 1 token with a bad offset")
        return Offset(offset)
    if version == 2:
        if state.get("q") != fingerprint(query):
            raise InvalidTokenError("token was issued for a different query")
        position = state.get("position")
        if not isinstance(position, int) or isinstance(position, bool) or position < 0:
            raise InvalidTokenError("token with a bad position")
        return Offset(position)
    raise InvalidTokenError(f"unknown token version {version!r}")
