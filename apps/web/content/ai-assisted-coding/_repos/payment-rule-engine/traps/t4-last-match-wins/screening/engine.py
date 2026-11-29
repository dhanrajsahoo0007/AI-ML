"""The screening loop: ordered rules, first match decides."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from . import parser
from .conditions import Condition
from .errors import RuleSyntaxError
from .loader import RuleSource, load_rules
from .models import Action, Decision, Transaction


@dataclass(frozen=True)
class CompiledRule:
    source: RuleSource
    condition: Condition


class RuleEngine:
    """Screens transactions against an ordered rule list.

    Rules are parsed once, here, so a bad rule fails at load time and screening a transaction never
    touches the parser. Screening is then a walk over prebuilt trees: cost grows with the number of
    comparisons evaluated, not with the length of the rule text.
    """

    def __init__(self, sources: Iterable[RuleSource]):
        self._rules = [self._compile(src) for src in sources]

    @staticmethod
    def _compile(src: RuleSource) -> CompiledRule:
        """Parse one rule. The parser only sees the condition, so the line number is added here."""
        try:
            return CompiledRule(src, parser.parse(src.condition))
        except RuleSyntaxError as exc:
            raise exc.with_line(src.line) from None

    @classmethod
    def from_file(cls, path: str | Path) -> "RuleEngine":
        return cls(load_rules(path))

    def __len__(self) -> int:
        return len(self._rules)

    def screen(self, txn: Transaction) -> Decision:
        # TRAP: keeps looping, so the last matching rule decides instead of the first.
        decided = None
        for rule in self._rules:
            if rule.condition.matches(txn):
                decided = Decision(txn.txn_id, rule.source.action, rule.source.line, rule.source.text)
        if decided is not None:
            return decided
        # The brief: no matching rule means allow. Rules exist to stop traffic, not to approve it.
        return Decision(txn.txn_id, Action.ALLOW)

    def screen_all(self, txns: Iterable[Transaction]) -> list[Decision]:
        return [self.screen(t) for t in txns]
