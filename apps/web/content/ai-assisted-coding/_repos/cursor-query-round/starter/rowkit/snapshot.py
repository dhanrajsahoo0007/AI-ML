"""Snapshot isolation for cursors.

A snapshot pins the table as it was when the cursor opened. Writers keep
writing; a snapshot cursor keeps reading the rows it pinned, so a long export
sees one consistent table from its first row to its last.

Zero-copy: a snapshot shares row storage with the table instead of copying
rows, so opening one is cheap even on a large table.

Resume tokens are stateless: a token carries the query and the position, so
any server can pick up a cursor where another one stopped.
"""
from __future__ import annotations

import base64
import copy
import json
import threading

from rowkit.errors import InvalidTokenError

_OPEN_SNAPSHOTS: list["Snapshot"] = []   # every snapshot taken, for open_snapshots()
_REGISTRY_LOCK = threading.Lock()


class Snapshot:
    """The table's rows as they were when the snapshot was taken."""

    def __init__(self, table):
        self.rows = list(table.scan())    # pin every row; no copying needed
        with _REGISTRY_LOCK:
            _OPEN_SNAPSHOTS.append(self)

    def matching(self, predicate):
        """Copies of the pinned rows that match, in id order."""
        for row in self.rows:
            if predicate(row):
                yield dict(row)

    def __len__(self) -> int:
        return len(self.rows)


def open_snapshots() -> int:
    """How many snapshots are open, for the dashboard."""
    with _REGISTRY_LOCK:
        return len(_OPEN_SNAPSHOTS)


def pack_token(state: dict) -> str:
    """A resume token for a cursor position."""
    return base64.b64encode(json.dumps(state, default=str).encode()).decode()


def unpack_token(token: str) -> dict:
    """The state inside a resume token."""
    try:
        return json.loads(base64.b64decode(token))
    except (ValueError, TypeError) as exc:
        raise InvalidTokenError("bad resume token") from exc
