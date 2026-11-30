"""Money helpers.

Every amount in armatch is a Decimal with two decimal places. Never a float:
0.1 + 0.2 is not 0.3 in binary, and finance notices a missing cent.
"""
import re
from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")
ZERO = Decimal("0.00")

_AMOUNT = re.compile(r"\d+(\.\d{1,2})?")


def parse_money(text: str) -> Decimal:
    """Read an amount written as text: "1347.6" -> Decimal("1347.60").

    Refuses signs, thousands separators, and more than two decimal places,
    rather than guess what was meant.
    """
    text = text.strip()
    if not _AMOUNT.fullmatch(text):
        raise ValueError(f"not an amount: {text!r}")
    return Decimal(text).quantize(CENT)


def fmt(amount: Decimal) -> str:
    """Print an amount the way the reports do: Decimal("1347.6") -> "1347.60"."""
    return str(amount.quantize(CENT, rounding=ROUND_HALF_UP))
