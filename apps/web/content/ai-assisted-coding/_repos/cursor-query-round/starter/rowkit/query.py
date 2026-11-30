"""Query: a table plus conditions. Builders return a new Query; a Query never changes."""
from __future__ import annotations

import itertools

from rowkit.cursor import Cursor
from rowkit.filters import Filter
from rowkit.snapshot import Snapshot, unpack_token


class Query:
    def __init__(self, table, filters: tuple[Filter, ...] = ()):
        self._table = table
        self._filters = tuple(filters)

    @property
    def table(self):
        return self._table

    def where(self, field: str, op: str, value) -> "Query":
        """Add a condition. All conditions must hold (AND)."""
        new = Filter.make(self._table.columns, field, op, value)
        return Query(self._table, self._filters + (new,))

    def order_by(self, field: str, descending: bool = False) -> "Query":
        """Sort the rows by one field. Not built yet (Part 2)."""
        raise NotImplementedError("Query.order_by: Part 2")

    def limit(self, n: int) -> "Query":
        """Return at most n rows. Not built yet (Part 2)."""
        raise NotImplementedError("Query.limit: Part 2")

    def matches(self, row: dict) -> bool:
        return all(f.matches(row) for f in self._filters)

    def describe(self) -> list:
        """The conditions as plain lists, for logs."""
        return [f.describe() for f in self._filters]

    def rows(self) -> list[dict]:
        """Copies of every matching row, in id order, read in one step."""
        return self._table.select(self.matches)

    def count(self) -> int:
        return sum(1 for row in self._table.scan() if self.matches(row))

    def cursor(self, snapshot: bool = False, resume: str | None = None) -> Cursor:
        """A forward-only cursor over the matching rows, in id order.

        By default the cursor reads the live table as it goes: it makes no
        promise about writes made while it is open.

        snapshot=True pins the rows as they are now, so the cursor is isolated
        from every write made while it is open.

        resume takes a token from Cursor.resume_token() and carries on where
        that cursor stopped. The token holds the query, so a resumed cursor
        sees exactly the rows the first one would have seen.
        """
        query, skip = self, 0
        if resume is not None:
            state = unpack_token(resume)
            query = Query(self._table, tuple(Filter.make(self._table.columns, *f) for f in state["where"]))
            skip = int(state["pos"])
        pinned = Snapshot(self._table) if snapshot else None
        if pinned is not None:
            rows = pinned.matching(query.matches)
        else:
            rows = (dict(row) for row in self._table.scan() if query.matches(row))
        return Cursor(itertools.islice(rows, skip, None), query=query, snapshot=pinned, position=skip)
