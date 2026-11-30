"""An in-memory table: rows are dicts keyed by "id", kept in id order.

Writers (insert, update, delete) take the table lock. Readers do not: scan()
copies the list of ids under the lock and then reads rows without it, so a
reader never makes a writer wait.
"""
from __future__ import annotations

import bisect
import threading
from collections.abc import Callable, Iterator, Sequence

from rowkit.errors import QueryError


class Table:
    def __init__(self, columns: Sequence[str]):
        cols = tuple(columns)
        if "id" not in cols:
            raise QueryError("a table needs an 'id' column")
        if len(set(cols)) != len(cols):
            raise QueryError(f"duplicate column names in {cols}")
        self.columns = cols
        self._rows: dict[object, dict] = {}   # id -> the live row
        self._ids: list = []                  # every id, sorted
        self._lock = threading.RLock()

    def __len__(self) -> int:
        return len(self._rows)

    def _check_fields(self, fields) -> None:
        unknown = sorted(set(fields) - set(self.columns))
        if unknown:
            raise QueryError(f"unknown columns {unknown}")

    def insert(self, row: dict) -> None:
        """Add one row. Every column must be present; the id must be new."""
        self._check_fields(row)
        missing = [c for c in self.columns if c not in row]
        if missing:
            raise QueryError(f"row is missing columns {missing}")
        with self._lock:
            if row["id"] in self._rows:
                raise QueryError(f"duplicate id {row['id']!r}")
            self._rows[row["id"]] = dict(row)
            bisect.insort(self._ids, row["id"])

    def update(self, row_id, **changes) -> None:
        """Change some fields of one row, in place. The id cannot change."""
        if "id" in changes:
            raise QueryError("the id of a row cannot change")
        self._check_fields(changes)
        with self._lock:
            row = self._rows.get(row_id)
            if row is None:
                raise KeyError(row_id)
            row.update(changes)

    def delete(self, row_id) -> None:
        with self._lock:
            if row_id not in self._rows:
                raise KeyError(row_id)
            del self._rows[row_id]
            del self._ids[bisect.bisect_left(self._ids, row_id)]

    def get(self, row_id) -> dict | None:
        """A copy of one row, or None."""
        row = self._rows.get(row_id)
        return None if row is None else dict(row)

    def scan(self) -> Iterator[dict]:
        """The live rows in id order.

        The ids are fixed when the scan starts: rows inserted later are not
        visited, rows deleted before the scan reaches them are skipped, and a
        row updated before the scan reaches it is read with its new values.
        """
        with self._lock:
            ids = list(self._ids)
        for row_id in ids:
            row = self._rows.get(row_id)
            if row is not None:
                yield row

    def select(self, predicate: Callable[[dict], bool]) -> list[dict]:
        """Copies of the rows that match, in id order, read under the lock in one step."""
        with self._lock:
            return [dict(self._rows[i]) for i in self._ids if predicate(self._rows[i])]
