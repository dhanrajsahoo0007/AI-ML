"""Money is a Decimal in dollars with two decimal places. Never a float. On the wire it is a string: "12.30"."""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def money(value) -> Decimal:
    """Parse an amount: a string such as "12.30", an int or a Decimal. Floats are refused."""
    if isinstance(value, (float, bool)):
        raise TypeError(f"money must not be a {type(value).__name__}: {value!r}")
    try:
        amount = Decimal(str(value))
    except InvalidOperation:
        raise ValueError(f"not an amount: {value!r}") from None
    if not amount.is_finite() or amount != amount.quantize(CENT):
        raise ValueError(f"an amount has at most two decimal places: {value!r}")
    return amount.quantize(CENT)


def round_cents(value: Decimal) -> Decimal:
    """Round an exact amount to the cent, half up: 1.725 becomes 1.73."""
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def fmt(value: Decimal) -> str:
    """The wire format both services use."""
    return str(value.quantize(CENT))
