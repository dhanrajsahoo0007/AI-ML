"""Snapshot cursors: the matching rows as they were when the cursor opened.

take() copies the matching rows, and only those, under the table lock, in one
step, before Query.cursor() returns. Writers change the table's own row dicts;
they never touch these copies, so updates, inserts and deletes made later do
not show. The copies belong to the cursor and go when it is closed or dropped:
nothing else keeps a reference to them.

Cost: one small dict per matching row at open. A statement export of a few
thousand transfers copies a few thousand dicts, not the whole table.

The other correct design is to version rows (writers replace a row dict instead
of changing it) and let the snapshot keep references; see INCIDENT.md.
"""
from __future__ import annotations

import copy


def take(table, predicate) -> list[dict]:
    """Copies of the rows that match, as of now."""
    matching = [row for row in table.scan() if predicate(row)]
    return copy.copy(matching)   # our own list, so writers cannot change it
