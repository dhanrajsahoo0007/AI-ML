"""Read the two input files: the risk team's rules and a batch of transactions.

The loader splits a rules file into (line, action, condition text) and stops there. It does not parse
conditions: that is the parser's job, so the two can be tested apart.
"""
from __future__ import annotations

import csv
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Iterable

from .errors import DataError, RuleSyntaxError
from .models import Action, Transaction


@dataclass(frozen=True)
class RuleSource:
    """One rule as written in the file, before its condition is parsed."""

    line: int
    action: Action
    condition: str

    @property
    def text(self) -> str:
        return f"{self.action.value}: {self.condition}"


def read_rules(lines: Iterable[str]) -> list[RuleSource]:
    """Split rule lines into RuleSource objects, in file order.

    Line numbers count every physical line, including blanks and comments, so they match what the
    risk analyst sees in an editor.
    """
    rules = []
    for number, raw in enumerate(lines, start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        head, sep, condition = line.partition(":")
        if not sep:
            raise RuleSyntaxError("expected '<action>: <condition>'", line=number)
        try:
            action = Action.parse(head)
        except ValueError:
            raise RuleSyntaxError(f"unknown action {head.strip()!r}", line=number) from None
        if not condition.strip():
            raise RuleSyntaxError("rule has no condition", line=number)
        rules.append(RuleSource(line=number, action=action, condition=condition.strip()))
    return rules


def load_rules(path: str | Path) -> list[RuleSource]:
    with open(path, encoding="utf-8") as fh:
        return read_rules(fh.read().splitlines())


TRANSACTION_COLUMNS = (
    "txn_id", "merchant", "amount", "currency", "country", "issuer_country", "channel", "card_brand", "mcc",
)


def read_transactions(rows: Iterable[dict[str, str]], first_line: int = 2) -> list[Transaction]:
    """Build Transactions from CSV rows. `first_line` is the file line of the first row (1 is the header)."""
    out = []
    for offset, row in enumerate(rows):
        line = first_line + offset
        missing = [c for c in TRANSACTION_COLUMNS if not (row.get(c) or "").strip()]
        if missing:
            raise DataError(f"missing value for {', '.join(missing)}", line=line)
        values = {c: row[c].strip() for c in TRANSACTION_COLUMNS}
        try:
            values["amount"] = Decimal(values["amount"])
        except InvalidOperation:
            raise DataError(f"amount {values['amount']!r} is not a number", line=line) from None
        if not values["amount"].is_finite():
            raise DataError(f"amount {values['amount']} is not finite", line=line)
        out.append(Transaction(**values))
    return out


def load_transactions(path: str | Path) -> list[Transaction]:
    with open(path, encoding="utf-8", newline="") as fh:
        return read_transactions(csv.DictReader(fh))
