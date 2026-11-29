"""Retry with exponential backoff. Use this; do not write another retry loop."""
from __future__ import annotations

from typing import Callable, TypeVar

from relay.store import StoreUnavailable

T = TypeVar("T")


def backoff_delays(attempts: int, base: float, cap: float = 1.0) -> list[float]:
    """Delays between attempts: base, 2*base, 4*base ... capped. One fewer than attempts."""
    return [min(cap, base * (2 ** i)) for i in range(max(0, attempts - 1))]


def call_with_retry(
    fn: Callable[[], T],
    clock,
    attempts: int = 3,
    base: float = 0.05,
    retry_on: tuple[type[BaseException], ...] = (StoreUnavailable,),
) -> T:
    """Call fn up to `attempts` times, sleeping on the injected clock between tries.

    Only exceptions in `retry_on` are retried. The last one is re-raised.
    """
    if attempts < 1:
        raise ValueError("attempts must be at least 1")
    delays = backoff_delays(attempts, base)
    for i in range(attempts):
        try:
            return fn()
        except retry_on:
            if i == attempts - 1:
                raise
            clock.sleep(delays[i])
    raise AssertionError("unreachable")
