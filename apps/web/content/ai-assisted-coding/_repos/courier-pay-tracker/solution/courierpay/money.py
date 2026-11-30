"""Money for courier pay. Finance signed off on these rules; read them before you add anything up.

1. Money is Decimal, never float. In binary floating point 19.90 * 0.25 is 4.97499999..., not 4.975.
2. A rate is dollars per hour with at most two decimals: "18.45".
3. Pay for a span of work is exact: rate * seconds / 3600, with no rounding. `pay_for` does this.
4. Round once. A figure is rounded to the cent only when it leaves the system: a total on a report, the
   amount of a payout. Add up the exact amounts first, then round the sum, half up (0.005 becomes 0.01).
   Never round each delivery and add the rounded lines: the cents drift, always in the courier's favour
   when they land on a half cent.
"""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation, localcontext

CENT = Decimal("0.01")
ZERO = Decimal("0")
SECONDS_PER_HOUR = 3600


def parse_money(value: str | Decimal) -> Decimal:
    """Read a rate or an amount: "18.45" or Decimal("18.45"). Raises ValueError for anything else.

    Floats are refused on purpose: by the time a value is a float, the cents may already be wrong.
    """
    if isinstance(value, bool) or not isinstance(value, (str, Decimal)):
        raise ValueError(f"money must be text or Decimal, not {type(value).__name__}: {value!r}")
    try:
        amount = Decimal(value.strip()) if isinstance(value, str) else value
    except InvalidOperation:
        raise ValueError(f"not an amount: {value!r}") from None
    if not amount.is_finite():
        raise ValueError(f"not a finite amount: {value!r}")
    if amount < 0:
        raise ValueError(f"amount cannot be negative: {value!r}")
    if amount.as_tuple().exponent < -2:
        raise ValueError(f"at most two decimals: {value!r}")
    return amount


def pay_for(hourly_rate: Decimal, seconds: int) -> Decimal:
    """Exact pay for `seconds` of work at `hourly_rate` dollars an hour. Not rounded (rule 3).

    50 significant digits keep even a repeating third of a cent far below anything rounding can see.
    """
    with localcontext() as ctx:
        ctx.prec = 50
        return hourly_rate * Decimal(seconds) / SECONDS_PER_HOUR


def round_cents(amount: Decimal) -> Decimal:
    """Round an exact amount to the cent, half up: 2.345 -> 2.35, 2.344 -> 2.34 (rule 4).

    Call it once, on a sum, at the moment the figure leaves the system.
    """
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def format_money(amount: Decimal) -> str:
    """Two decimals, no currency sign, no thousands separator: what the report prints."""
    return f"{round_cents(amount):.2f}"
