"""The screening loop: ordered rules, first match decides."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from . import parser
from .conditions import Condition
from .loader import RuleSource, load_rules
from .models import Action, Decision, Transaction


@dataclass(frozen=True)
class CompiledRule:
    source: RuleSource
    condition: Condition


class RuleEngine:
    """Screens transactions against an ordered rule list.

    Rules are parsed once, here, so a bad rule fails at load time and screening a transaction never
    touches the parser.
    """

    def __init__(self, sources: Iterable[RuleSource]):
        self._rules = [CompiledRule(src, parser.parse(src.condition)) for src in sources]

    @classmethod
    def from_file(cls, path: str | Path) -> "RuleEngine":
        return cls(load_rules(path))

    def __len__(self) -> int:
        return len(self._rules)

    def screen(self, txn: Transaction) -> Decision:
        for rule in self._rules:
            if rule.condition.matches(txn):
                return Decision(txn.txn_id, rule.source.action, rule.source.line, rule.source.text)
        # Nothing matched. Fail safe: send unknown traffic to a human.
        return Decision(txn.txn_id, Action.REVIEW)

    def screen_all(self, txns: Iterable[Transaction]) -> list[Decision]:
        return [self.screen(t) for t in txns]
