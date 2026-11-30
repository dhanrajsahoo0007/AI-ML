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
- resume_token() returns a token that Query.cursor(resume=...) accepts to carry
  on after the rows this cursor has returned.

RK-38 added the lookahead slot, so peek() works on a source that can only be
read forward, such as a generator over the table.
"""
from __future__ import annotations

from collections.abc import Iterable

from rowkit.errors import CursorClosedError, QueryError
from rowkit.snapshot import pack_token

_EMPTY = object()   # the lookahead slot holds nothing


class Cursor:
    def __init__(self, rows: Iterable[dict], query=None, snapshot=None, position: int = 0):
        self._source = iter(rows)
        self._ahead = _EMPTY      # a row peek() has pulled but nobody has consumed
        self._closed = False
        self._query = query           # the query, for resume tokens
        self._snapshot = snapshot     # keeps pinned rows alive while the cursor is open
        self._position = position     # rows consumed so far, including any a resume skipped

    @property
    def closed(self) -> bool:
        return self._closed

    def _check_open(self) -> None:
        if self._closed:
            raise CursorClosedError("cursor is closed")

    def _pull(self) -> dict | None:
        """The next row from the source, or None when it runs dry."""
        return next(self._source, None)

    def peek(self) -> dict | None:
        """The next row without consuming it, or None at the end."""
        if self._ahead is _EMPTY:
            self._ahead = self._pull()
        return self._ahead

    def fetch_one(self) -> dict | None:
        """Consume and return the next row, or None at the end."""
        row = self._pull()
        self._ahead = _EMPTY
        if row is not None:
            self._position += 1
        return row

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
        if self.peek() is None:
            raise StopIteration
        return self.fetch_one()

    def resume_token(self) -> str:
        """A token that resumes this cursor's query after the rows read so far."""
        self._check_open()
        return pack_token({"where": self._query.describe(), "pos": self._position})

    def close(self) -> None:
        """Release the rows. Reads after close raise CursorClosedError."""
        self._closed = True
        self._source = iter(())   # let the rows be freed
        self._snapshot = None     # and the pinned snapshot

    def __enter__(self) -> "Cursor":
        return self

    def __exit__(self, *exc) -> None:
        self.close()
