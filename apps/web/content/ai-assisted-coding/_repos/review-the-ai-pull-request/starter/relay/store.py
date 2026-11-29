"""The event store contract, and MemoryStore, the in-memory fake every test uses.

The real store's limits (see README):
  - at most MAX_BATCH events per write_batch call;
  - each call costs CALL_COST_S plus PER_EVENT_COST_S per event;
  - StoreUnavailable: nothing from the call was written, safe to retry;
  - BatchRejected: one or more events refused, nothing from the call was written;
  - no de-duplication: writing an event twice stores it twice.
"""
from __future__ import annotations

from typing import Callable, Iterable

from relay.events import Event

MAX_BATCH = 50
CALL_COST_S = 0.002
PER_EVENT_COST_S = 0.00005


class StoreError(Exception):
    """Base class for store failures."""


class StoreUnavailable(StoreError):
    """The store is briefly down. Nothing from the call was written."""


class BatchRejected(StoreError):
    """The store refused some events. Nothing from the call was written."""

    def __init__(self, bad_ids: Iterable[str]) -> None:
        self.bad_ids = sorted(set(bad_ids))
        super().__init__(f"rejected ids: {', '.join(self.bad_ids)}")


class MemoryStore:
    """Fake store with the real store's contract and cost model.

    Fault injection for tests:
      - fail_next(n): the next n calls raise StoreUnavailable;
      - reject_keys: events with these keys make the whole call raise BatchRejected;
      - on_write: called with the batch at the start of every call, before any fault.
    """

    def __init__(self, clock, max_batch: int = MAX_BATCH) -> None:
        self._clock = clock
        self._max_batch = max_batch
        self._fail_next = 0
        self.reject_keys: set[str] = set()
        self.on_write: Callable[[list[Event]], None] | None = None
        self.rows: list[Event] = []
        self.calls = 0
        self.batch_sizes: list[int] = []

    def max_batch(self) -> int:
        return self._max_batch

    def fail_next(self, n: int) -> None:
        self._fail_next = n

    def write(self, event: Event) -> None:
        self.write_batch([event])

    def write_batch(self, events: list[Event]) -> None:
        events = list(events)
        self.calls += 1
        if self.on_write is not None:
            self.on_write(events)
        self._clock.advance(CALL_COST_S + PER_EVENT_COST_S * len(events))
        if len(events) > self._max_batch:
            raise ValueError(f"batch of {len(events)} exceeds the store limit of {self._max_batch}")
        if self._fail_next > 0:
            self._fail_next -= 1
            raise StoreUnavailable("store unavailable")
        bad = [e.id for e in events if e.key in self.reject_keys]
        if bad:
            raise BatchRejected(bad)
        self.batch_sizes.append(len(events))
        self.rows.extend(events)

    def ids(self) -> list[str]:
        return [e.id for e in self.rows]
