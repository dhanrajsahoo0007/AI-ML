"""Helpers for the team's tests."""
from decimal import Decimal
from pathlib import Path

from rowkit.loader import TRANSFER_COLUMNS, load_table
from rowkit.table import Table

DATA = Path(__file__).resolve().parent.parent / "data" / "transfers.json"


def sample_table() -> Table:
    """The 72 transfers in data/transfers.json."""
    return load_table(DATA)


def small_table(n: int, **fields) -> Table:
    """n transfers tr-000 .. tr-(n-1) on one account, one second apart."""
    table = Table(TRANSFER_COLUMNS)
    for i in range(n):
        row = {"id": f"tr-{i:03d}", "account": "acct-test", "amount": Decimal("10.00"),
               "currency": "EUR", "created_at": 1_000 + i, "status": "settled"}
        row.update(fields)
        table.insert(row)
    return table


def ids(rows) -> list:
    return [row["id"] for row in rows]
