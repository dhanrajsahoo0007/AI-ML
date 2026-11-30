"""Query: a table plus conditions, an order and a limit. Builders return a new Query; a Query never changes."""
from __future__ import annotations

from rowkit import tokens
from rowkit.cursor import Cursor
from rowkit.errors import QueryError
from rowkit.filters import Filter
from rowkit.snapshot import take as take_snapshot


class Query:
    def __init__(self, table, filters: tuple[Filter, ...] = (), order: tuple[str, bool] = ("id", False),
                 limit: int | None = None):
        self._table = table
        self._filters = tuple(filters)
        self._order = order      # (field, descending); ties always go to id, in the same direction
        self._limit = limit

    @property
    def table(self):
        return self._table

    def _with(self, **changes) -> "Query":
        parts = {"filters": self._filters, "order": self._order, "limit": self._limit, **changes}
        return Query(self._table, **parts)

    def where(self, field: str, op: str, value) -> "Query":
        """Add a condition. All conditions must hold (AND)."""
        return self._with(filters=self._filters + (Filter.make(self._table.columns, field, op, value),))

    def order_by(self, field: str, descending: bool = False) -> "Query":
        """Sort by one field, then by id in the same direction. A second call replaces the first."""
        if field not in self._table.columns:
            raise QueryError(f"unknown field {field!r}")
        return self._with(order=(field, bool(descending)))

    def limit(self, n: int) -> "Query":
        """A cursor returns at most n rows in total."""
        if not isinstance(n, int) or isinstance(n, bool) or n < 0:
            raise QueryError(f"limit needs an int of 0 or more, got {n!r}")
        return self._with(limit=n)

    @property
    def key_fields(self) -> tuple:
        field = self._order[0]
        return ("id",) if field == "id" else (field, "id")

    @property
    def descending(self) -> bool:
        return self._order[1]

    def sort_key(self, row: dict) -> tuple:
        """The row's place in this query's order. Unique, because it ends with the id."""
        return tuple(row[f] for f in self.key_fields)

    def matches(self, row: dict) -> bool:
        return all(f.matches(row) for f in self._filters)

    def describe(self) -> list:
        """The conditions as plain lists, for logs and token fingerprints."""
        return [f.describe() for f in self._filters]

    def rows(self) -> list[dict]:
        """Copies of every matching row, in the query's order, read in one step."""
        return sorted(self._table.select(self.matches), key=self.sort_key, reverse=self.descending)

    def count(self) -> int:
        return sum(1 for row in self._table.scan() if self.matches(row))

    def cursor(self, *, snapshot: bool = False, resume: str | None = None) -> Cursor:
        """A forward-only cursor over the matching rows, in the query's order.

        snapshot=False: the cursor reads the live table and makes no promise about
        writes made while it is open. snapshot=True: the rows are copied now, under
        the table lock, so the cursor sees the table as it is when this returns.

        resume: a token from paginate or Cursor.resume_token() for this same query.
        The cursor starts right after the row it names. The token only says where
        to start; this query decides what matches.
        """
        start = tokens.read_token(resume, self) if resume is not None else tokens.START

        def rows():   # built on the first read, so opening a cursor costs nothing
            found = take_snapshot(self._table, self.matches) if snapshot else [
                row for row in self._table.scan() if self.matches(row)]
            found.sort(key=self.sort_key, reverse=self.descending)
            found = start.apply(found, self)
            yield from (found if self._limit is None else found[:self._limit])

        return Cursor(rows(), key_of=self.sort_key, token_for=lambda key: tokens.token_after(self, key),
                      start_token=resume)
