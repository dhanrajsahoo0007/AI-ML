"""Core value types: a transaction, the actions a rule can take, and the decision the engine returns."""
from __future__ import annotations

import enum
from dataclasses import dataclass, fields
from decimal import Decimal


class Action(enum.Enum):
    """What a matching rule does to a transaction."""

    BLOCK = "block"
    REVIEW = "review"
    ALLOW = "allow"

    @classmethod
    def parse(cls, word: str) -> "Action":
        """Map the word in a rules file to an Action. Raises ValueError for an unknown word."""
        return cls(word.strip().lower())


@dataclass(frozen=True, slots=True)
class Transaction:
    """One card payment as the screening service sees it.

    `amount` is a Decimal in the transaction currency's major unit (120.50 means 120 units and 50 cents).
    It is never a float: money must compare exactly.
    """

    txn_id: str
    merchant: str
    amount: Decimal
    currency: str
    country: str
    issuer_country: str
    channel: str
    card_brand: str
    mcc: str

    def field(self, name: str):
        """Return the value of the named field. Raises KeyError for a name that is not a field."""
        if name not in FIELD_TYPES:
            raise KeyError(name)
        return getattr(self, name)


# The type of every field a rule may name. The parser uses this to reject unknown fields and type mismatches
# when the rules are loaded, not when the first transaction arrives.
FIELD_TYPES: dict[str, type] = {
    f.name: (Decimal if f.name == "amount" else str) for f in fields(Transaction)
}


@dataclass(frozen=True)
class Decision:
    """The engine's answer for one transaction.

    `rule_line` is the line number in the rules file of the rule that decided, or None when no rule matched
    and the default applied. Analysts use it to find the rule behind a block.
    """

    txn_id: str
    action: Action
    rule_line: int | None = None
    rule_text: str | None = None

    @property
    def defaulted(self) -> bool:
        return self.rule_line is None
