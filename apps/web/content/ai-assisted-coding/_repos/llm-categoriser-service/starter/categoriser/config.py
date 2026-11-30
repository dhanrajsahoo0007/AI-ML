"""Settings for one categorise job."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from .models import CATEGORIES


@dataclass(frozen=True)
class Config:
    categories: tuple[str, ...] = CATEGORIES
    timeout_s: float = 8.0  # the longest we wait for one call
    max_attempts: int = 3  # calls per ticket, counting the first
    retry_base_s: float = 0.5  # the wait before the first retry; it doubles after that
    max_in_flight: int = 4  # calls at once; our provider account allows 4 for this job
    max_tokens: int = 64  # the longest reply we accept; a good reply is about 15 tokens
    # Our contract rates, in dollars per million tokens. Input is the prompt, output is the reply.
    price_in_per_mtok: Decimal = Decimal("0.80")
    price_out_per_mtok: Decimal = Decimal("4.00")
