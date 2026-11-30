"""Counts the calls and tokens one job uses, and prices them."""
from __future__ import annotations

import threading
from decimal import Decimal

from .llm import Completion

MILLION = Decimal(1_000_000)


class Meter:
    """Prices are dollars per million tokens. Input tokens are the prompt; output tokens are the reply.

    Worker threads share one meter, so every update holds the lock: `+=` on an attribute is a read and a write,
    and two threads can interleave between them and lose a count.
    """

    def __init__(self, price_in_per_mtok: Decimal, price_out_per_mtok: Decimal) -> None:
        self.price_in = price_in_per_mtok
        self.price_out = price_out_per_mtok
        self.calls = 0
        self.input_tokens = 0
        self.output_tokens = 0
        self._lock = threading.Lock()

    def record(self, completion: Completion | None) -> None:
        """Count one call. Pass None for a call that failed: it reports no tokens."""
        with self._lock:
            self.calls += 1
            if completion is not None:
                self.input_tokens += completion.input_tokens
                self.output_tokens += completion.output_tokens

    def cost(self) -> Decimal:
        with self._lock:
            return (self.input_tokens * self.price_in + self.output_tokens * self.price_out) / MILLION
