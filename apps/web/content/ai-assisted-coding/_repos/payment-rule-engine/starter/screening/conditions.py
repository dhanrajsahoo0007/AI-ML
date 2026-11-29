"""The parsed form of a rule condition."""
from __future__ import annotations

from .models import Transaction


class Condition:
    """Something that is true or false for a transaction. The parser builds a tree of these."""

    def matches(self, txn: Transaction) -> bool:
        raise NotImplementedError
