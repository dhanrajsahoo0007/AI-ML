"""Load transfers from a JSON file into a Table.

Amounts are strings in the file ("12.30") and Decimals in the table, so no
amount ever passes through a float.
"""
from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

from rowkit.table import Table

TRANSFER_COLUMNS = ("id", "account", "amount", "currency", "created_at", "status")


def load_table(path) -> Table:
    table = Table(TRANSFER_COLUMNS)
    for item in json.loads(Path(path).read_text(encoding="utf-8")):
        row = dict(item)
        row["amount"] = Decimal(row["amount"])
        row["created_at"] = int(row["created_at"])
        table.insert(row)
    return table
