"""Forward-only cursors.

A cursor reads its rows once, front to back. It never goes back.

- peek() returns the next row without consuming it, or None at the end.
  Calling it again returns the same row.
- fetch_one() consumes and returns the next row, or None at the end.
- fetch_many(n) consumes and returns up to n rows, or [] at the end.
- for row in cursor yields each remaining row once.
- After the last row, every read keeps returning nothing.
- close() releases the rows. After it, every read raises CursorClosedError.
  Closing twice is fine, and a with block closes the cursor.
- resume_token() names the last row returned (a peeked row does not count);
  Query.cursor(resume=token) starts right after it.

RK-38 added the lookahead slot, so peek() works on a source that can only be
read forward. RK-41: every consuming read takes the peeked row first. Before
that fix fetch_one() pulled a fresh row and threw the peeked one away, so a
for loop (peek, then fetch_one) lost every other row.
"""
from __future__ import annotations

from collections.abc import Callable, Iterable

from rowkit.errors import CursorClosedError, QueryError

_EMPTY = object()   # the lookahead slot holds nothing


class Cursor:
    def __init__(self, rows: Iterable[dict], key_of: Callable[[dict], tuple] | None = None,
                 token_for: Callable[[tuple | None], str] | None = None, start_token: str | None = None):
        self._source = iter(rows)
        self._ahead = _EMPTY        # a row peek() has pulled but nobody has consumed
        self._closed = False
        self._key_of = key_of        # row -> its place in the query's order
        self._token_for = token_for  # that place -> a resume token
        self._start_token = start_token
        self._last_key = _EMPTY     # place of the last row returned

    @property
    def closed(self) -> bool:
        return self._closed

    def _check_open(self) -> None:
        if self._closed:
            raise CursorClosedError("cursor is closed")

    def peek(self) -> dict | None:
        """The next row without consuming it, or None at the end."""
        self._check_open()
        if self._ahead is _EMPTY:
            self._ahead = next(self._source, None)
        return None if self._ahead is None else dict(self._ahead)

    def fetch_one(self) -> dict | None:
        """Consume and return the next row, or None at the end."""
        self._check_open()
        if self._ahead is _EMPTY:
            row = next(self._source, None)
        else:
            row, self._ahead = self._ahead, _EMPTY
        if row is None:
            return None
        if self._key_of is not None:
            self._last_key = self._key_of(row)
        return dict(row)

    def fetch_many(self, n: int) -> list[dict]:
        """Consume and return up to n rows, or [] at the end."""
        self._check_open()
        if not isinstance(n, int) or isinstance(n, bool) or n < 0:
            raise QueryError(f"fetch_many needs an int of 0 or more, got {n!r}")
        rows = []
        while len(rows) < n:
            row = self.fetch_one()
            if row is None:
                break
            rows.append(row)
        return rows

    def __iter__(self) -> "Cursor":
        return self

    def __next__(self) -> dict:
        row = self.fetch_one()
        if row is None:
            raise StopIteration
        return row

    def resume_token(self) -> str:
        """A token that starts a new cursor right after the last row this one returned."""
        self._check_open()
        if self._token_for is None:
            raise QueryError("this cursor cannot be resumed")
        if self._last_key is _EMPTY:
            return self._start_token if self._start_token is not None else self._token_for(None)
        return self._token_for(self._last_key)

    def close(self) -> None:
        """Release the rows. Reads after close raise CursorClosedError."""
        self._closed = True
        self._source = iter(())
        self._ahead = _EMPTY

    def __enter__(self) -> "Cursor":
        return self

    def __exit__(self, *exc) -> None:
        self.close()
