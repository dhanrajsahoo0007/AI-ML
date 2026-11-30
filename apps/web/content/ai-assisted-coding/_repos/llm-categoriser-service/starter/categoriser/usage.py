"""Counts the calls and tokens one job uses, and prices them."""
from __future__ import annotations

from decimal import Decimal

from .llm import Completion

MILLION = Decimal(1_000_000)


class Meter:
    """Prices are dollars per million tokens. Input tokens are the prompt; output tokens are the reply."""

    def __init__(self, price_in_per_mtok: Decimal, price_out_per_mtok: Decimal) -> None:
        self.price_in = price_in_per_mtok
        self.price_out = price_out_per_mtok
        self.calls = 0
        self.input_tokens = 0
        self.output_tokens = 0

    def record(self, completion: Completion | None) -> None:
        """Count one call. Pass None for a call that failed: it reports no tokens."""
        self.calls += 1
        if completion is not None:
            self.input_tokens += completion.input_tokens
            self.output_tokens += completion.output_tokens

    def cost(self) -> Decimal:
        per_input_token = self.price_in / MILLION
        per_output_token = self.price_in / MILLION
        return self.input_tokens * per_input_token + self.output_tokens * per_output_token
