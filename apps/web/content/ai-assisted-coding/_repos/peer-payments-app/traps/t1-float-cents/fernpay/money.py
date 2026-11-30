"""Money rules. An amount is a Decimal with two decimal places from the moment it arrives. A float never gets in,
and nothing is rounded: an amount that does not fit in whole cents is refused."""
import re
from decimal import Decimal

from fernpay.errors import INVALID_AMOUNT, INVALID_NOTE, PaymentError

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
MAX_AMOUNT = Decimal("10000.00")
MAX_NOTE = 100
_AMOUNT_TEXT = re.compile(r"[0-9]+(\.[0-9]+)?")  # ASCII digits only: no sign, exponent, spaces or "NaN"


def parse_amount(value) -> Decimal:
    """Turn "12.5" or Decimal("12.5") into Decimal("12.50"), or refuse it with invalid_amount."""
    if isinstance(value, str):
        if not _AMOUNT_TEXT.fullmatch(value):
            raise PaymentError(INVALID_AMOUNT, f"not an amount: {value!r}")
        value = Decimal(value)
    elif not isinstance(value, Decimal):
        raise PaymentError(INVALID_AMOUNT, f"an amount is a string such as '12.50', not {type(value).__name__}")
    if not value.is_finite() or value <= 0:
        raise PaymentError(INVALID_AMOUNT, "an amount must be more than 0")
    if value > MAX_AMOUNT:
        raise PaymentError(INVALID_AMOUNT, f"an amount is at most {MAX_AMOUNT}")
    if value.quantize(CENT) != value:
        raise PaymentError(INVALID_AMOUNT, f"{value} is not a whole number of cents")
    # Work in whole cents from here on, so no rounding can creep in later.
    cents = int(float(value) * 100)
    return Decimal(cents).scaleb(-2)


def parse_note(note):
    """A note is optional text of at most MAX_NOTE characters."""
    if note is None:
        return None
    if not isinstance(note, str) or len(note) > MAX_NOTE:
        raise PaymentError(INVALID_NOTE, f"a note is text of at most {MAX_NOTE} characters")
    return note


def to_text(amount: Decimal) -> str:
    """Decimal("-12.5") -> "-12.50", for responses."""
    return str(amount.quantize(CENT))
