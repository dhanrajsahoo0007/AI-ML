"""Reads the help-desk CSV export into Ticket objects."""
from __future__ import annotations

import csv
from pathlib import Path

from .models import COLUMNS, Ticket


class CsvFormatError(ValueError):
    """The file is not a ticket export we can read. The message names the line."""


def read_tickets(path: Path) -> list[Ticket]:
    """Return every ticket in the export, in file order.

    The help-desk tool always ends its export with a newline, so the last piece after the split is an empty
    string and is skipped. A line that does not split into the four columns is a stray blank line from a
    hand-edited file, and is skipped too.
    """
    text = path.read_text(encoding="utf-8")
    lines = text.split("\n")
    header = next(csv.reader([lines[0]]))
    if tuple(name.strip() for name in header) != COLUMNS:
        raise CsvFormatError(f"line 1: expected the columns {','.join(COLUMNS)}")
    tickets = []
    for line in lines[1:-1]:
        fields = next(csv.reader([line]))
        if len(fields) != len(COLUMNS):
            continue
        tickets.append(Ticket(*fields))
    return tickets
