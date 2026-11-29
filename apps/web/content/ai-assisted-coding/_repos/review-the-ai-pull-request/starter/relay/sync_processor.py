"""The original processor: one store call per event. Kept as the reference and the fallback."""
from __future__ import annotations

import logging

from relay.events import Event, validate
from relay.retry import call_with_retry
from relay.store import BatchRejected, StoreUnavailable

log = logging.getLogger("relay")


class SyncProcessor:
    """Writes each event before `submit` returns.

    Simple and correct, and slow: one store call (about 2 ms) per event caps an instance near
    480 events per second.
    """

    def __init__(self, config, store, clock, dlq, metrics) -> None:
        self._config = config
        self._store = store
        self._clock = clock
        self._dlq = dlq
        self._metrics = metrics
        self._closed = False

    @property
    def closed(self) -> bool:
        return self._closed

    def submit(self, event: Event) -> bool:
        if self._closed:
            return False
        reason = validate(event)
        if reason is not None:
            self._metrics.incr("rejected")
            return False
        self._metrics.incr("accepted")
        try:
            call_with_retry(
                lambda: self._store.write(event),
                self._clock,
                attempts=self._config.max_attempts,
                base=self._config.retry_base_s,
            )
        except BatchRejected:
            self._dead_letter(event, "store_rejected")
            return True
        except StoreUnavailable:
            self._dead_letter(event, "store_unavailable")
            return True
        self._metrics.incr("written")
        return True

    def _dead_letter(self, event: Event, reason: str) -> None:
        log.warning("dead-lettering %s: %s", event.id, reason)
        self._dlq.record(event, reason)
        self._metrics.incr("dead_lettered")

    def tick(self) -> None:
        """Nothing is buffered, so there is nothing to do on a timer."""

    def close(self) -> None:
        self._closed = True
