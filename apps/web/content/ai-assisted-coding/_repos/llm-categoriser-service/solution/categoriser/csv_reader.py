"""Reads the help-desk CSV export into Ticket objects."""
from __future__ import annotations

import csv
from pathlib import Path

from .models import COLUMNS, Ticket


class CsvFormatError(ValueError):
    """The file is not a ticket export we can read. The message names the line."""


def read_tickets(path: Path) -> list[Ticket]:
    """Return every ticket in the export, in file order.

    The csv module does the splitting, so a quoted message keeps its commas, quotes and line breaks, and the last
    row counts whether or not the file ends with a newline. A blank line is skipped. Any other row without exactly
    the four columns refuses the whole file: half an export read silently is worse than none.
    """
    try:
        with path.open(encoding="utf-8-sig", newline="") as handle:
            return _parse(csv.reader(handle))
    except UnicodeDecodeError as exc:
        raise CsvFormatError(f"the file is not UTF-8 ({exc.reason} at byte {exc.start})") from None
    except csv.Error as exc:
        raise CsvFormatError(str(exc)) from None


def _parse(reader) -> list[Ticket]:
    header = next(reader, None)
    if header is None or tuple(name.strip() for name in header) != COLUMNS:
        raise CsvFormatError(f"line 1: expected the columns {','.join(COLUMNS)}")
    tickets = []
    first_line = reader.line_num + 1
    for fields in reader:
        if fields:
            if len(fields) != len(COLUMNS):
                raise CsvFormatError(f"line {first_line}: expected {len(COLUMNS)} fields, found {len(fields)}")
            tickets.append(Ticket(*fields))
        first_line = reader.line_num + 1
    return tickets
