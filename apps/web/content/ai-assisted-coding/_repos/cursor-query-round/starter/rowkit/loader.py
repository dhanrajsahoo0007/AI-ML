"""Load transfers from a JSON file into a Table.

Amounts are strings in the file ("12.30") and Decimals in the table, so no
amount ever passes through a float. Every row is checked against the schema
before it is inserted; one bad row refuses the whole file.
"""
from __future__ import annotations

import json
from decimal import Decimal, InvalidOperation
from pathlib import Path

from rowkit.errors import QueryError
from rowkit.schema import TRANSFER_COLUMNS, check_transfer
from rowkit.table import Table

__all__ = ["TRANSFER_COLUMNS", "load_table"]


def load_table(path) -> Table:
    table = Table(TRANSFER_COLUMNS)
    for number, item in enumerate(json.loads(Path(path).read_text(encoding="utf-8")), start=1):
        row = dict(item)
        try:
            row["amount"] = Decimal(row["amount"])
        except (InvalidOperation, KeyError, TypeError) as exc:
            raise QueryError(f"{path}: transfer {number} has a bad amount") from exc
        check_transfer(row)
        table.insert(row)
    return table
