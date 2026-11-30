"""The transfers table: its columns and the type of each.

Table itself only knows column names. Code that loads transfers checks each
row here first, so a float amount or a text timestamp never reaches a query.
"""
from __future__ import annotations

from decimal import Decimal

from rowkit.errors import QueryError

TRANSFER_TYPES = {
    "id": str,
    "account": str,
    "amount": Decimal,
    "currency": str,
    "created_at": int,
    "status": str,
}
TRANSFER_COLUMNS = tuple(TRANSFER_TYPES)
STATUSES = ("pending", "settled", "returned")


def check_transfer(row: dict) -> None:
    """Raise QueryError unless row has every column with the right type and a known status."""
    for column, kind in TRANSFER_TYPES.items():
        value = row.get(column)
        if not isinstance(value, kind) or isinstance(value, bool):
            raise QueryError(f"transfer {row.get('id')!r}: {column} must be {kind.__name__}, got {value!r}")
    if not row["amount"].is_finite():
        raise QueryError(f"transfer {row['id']!r}: amount must be a finite number")
    if row["status"] not in STATUSES:
        raise QueryError(f"transfer {row['id']!r}: unknown status {row['status']!r}")
