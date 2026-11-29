"""Small helpers shared by the tests: a transaction factory and an engine built from rule lines."""
from decimal import Decimal

from screening.engine import RuleEngine
from screening.loader import read_rules
from screening.models import Transaction

DEFAULTS = dict(
    txn_id="t-1", merchant="Lantern Books", amount="100.00", currency="NZD", country="NZ",
    issuer_country="NZ", channel="online", card_brand="tern", mcc="5942",
)


def txn(**overrides) -> Transaction:
    values = {**DEFAULTS, **overrides}
    values["amount"] = Decimal(str(values["amount"]))
    return Transaction(**values)


def engine(*lines: str) -> RuleEngine:
    """Build an engine from rule lines. Line 1 is the first argument."""
    return RuleEngine(read_rules(lines))


def action(rules, **overrides) -> str:
    """Screen one transaction against a list of rule lines and return the action word."""
    return engine(*rules).screen(txn(**overrides)).action.value
