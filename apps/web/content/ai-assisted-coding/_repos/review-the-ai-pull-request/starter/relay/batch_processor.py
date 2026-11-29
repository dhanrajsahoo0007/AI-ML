"""Batching processor: buffers accepted events and writes them to the store in batches.

Why: the sync processor makes one store call per event (about 2 ms each), which caps an
instance near 480 events per second. Writing up to `batch_size` events per call amortises
the fixed cost of each call across the whole batch.

Design:
  - submit() validates the event and appends it to an in-memory buffer.
  - When the buffer reaches `batch_size`, the front batch is flushed to the store.
  - tick() (called by the service every 10 ms) flushes a partial batch once the oldest
    event has waited long enough, and re-sends batches that failed earlier.
  - A batch that fails with StoreUnavailable goes to a retry queue, so a short store
    outage never blocks intake.
  - Any other store error is caught and logged, so one bad batch can never crash the
    service.

Thread safety: the buffer is guarded by a lock. Store I/O happens outside the lock, so a
slow store call never blocks submit() on other request threads.
"""
from __future__ import annotations

import json
import logging
import threading
from collections import deque

from relay.events import Event
from relay.store import StoreUnavailable

log = logging.getLogger("relay")

# A partial batch is flushed once its oldest event has waited this long.
_MAX_WAIT_S = 0.25


def _payload_size(payload: dict) -> int:
    """Byte size of a payload as compact JSON.

    Uses the C-accelerated `jsonsize_accel` package when it is installed (about 3x faster
    on large payloads) and falls back to the standard library otherwise.
    """
    try:
        import jsonsize_accel  # optional speed-up

        return jsonsize_accel.compact_size(payload)
    except ImportError:
        return len(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))


def _is_valid(event: Event) -> bool:
    """Hot-path check: an event needs an id and a key to be routed to the store."""
    return bool(event.id) and bool(event.key)


class BatchProcessor:
    """Buffers events and writes them in batches of up to `config.batch_size`.

    Same interface as SyncProcessor: submit(), tick(), close(), plus start() and stats().
    """

    def __init__(self, config, store, clock, dlq, metrics) -> None:
        self._config = config
        self._store = store
        self._clock = clock
        self._dlq = dlq
        self._metrics = metrics
        self._batch_size = config.batch_size
        self._lock = threading.Lock()
        self._buffer: list[Event] = []
        self._oldest_at: float | None = None
        self._retry_queue: deque[list[Event]] = deque()
        self._closed = False
        self._started = False
        self._stats = {"batches": 0, "events": 0, "retries": 0, "bytes": 0, "errors": 0}

    # ------------------------------------------------------------------ lifecycle

    def start(self) -> None:
        """Check that the store can take our batch size. Raises RuntimeError if not."""
        limit = self._store.max_batch()
        if self._batch_size < 1 or self._batch_size > limit:
            raise RuntimeError(f"batch_size {self._batch_size} is outside the store limit 1..{limit}")
        self._started = True
        log.info(f"batch processor started: batch_size={self._batch_size}")

    @property
    def closed(self) -> bool:
        return self._closed

    @property
    def buffered(self) -> int:
        """Events accepted but not yet written."""
        with self._lock:
            return len(self._buffer)

    def stats(self) -> dict:
        """Counters for the health endpoint."""
        return self._stats

    # ------------------------------------------------------------------ intake

    def submit(self, event: Event) -> bool:
        """Accept an event for writing. Returns False if the event is refused."""
        if self._closed:
            return False
        if not _is_valid(event):
            self._metrics.incr("rejected")
            return False
        with self._lock:
            if not self._buffer:
                self._oldest_at = self._clock.now()
            self._buffer.append(event)
            full = len(self._buffer) >= self._batch_size
        self._metrics.incr("accepted")
        if full:
            self.flush()
        return True

    # ------------------------------------------------------------------ output

    def flush(self) -> int:
        """Write one batch from the front of the buffer. Returns the number of events sent."""
        with self._lock:
            batch = self._buffer[: self._batch_size]
        if not batch:
            return 0
        self._write(batch)
        with self._lock:
            del self._buffer[: len(batch)]
            self._oldest_at = self._clock.now() if self._buffer else None
        return len(batch)

    def _write(self, batch: list[Event]) -> None:
        """Send one batch to the store, recording the outcome."""
        try:
            self._store.write_batch(batch)
        except StoreUnavailable:
            log.warning(f"store unavailable; queueing {len(batch)} events for retry")
            self._retry_queue.append(list(batch))
            self._stats["retries"] += 1
            return
        except Exception:
            # A bad batch must never take the service down.
            log.exception(f"batch write failed ({len(batch)} events)")
            self._stats["errors"] += 1
            return
        self._stats["batches"] += 1
        self._stats["events"] += len(batch)
        self._stats["bytes"] += sum(_payload_size(e.payload) for e in batch)
        self._metrics.incr("written", len(batch))

    def tick(self) -> None:
        """Flush a partial batch that has waited long enough, then re-send failed batches."""
        now = self._clock.now()
        with self._lock:
            due = self._oldest_at is not None and now - self._oldest_at >= _MAX_WAIT_S
        if due:
            self.flush()
        # Fresh data goes first, so a recovering store does not add latency to new events.
        for _ in range(len(self._retry_queue)):
            self._write(self._retry_queue.popleft())

    def close(self) -> None:
        """Stop accepting events. Anything still buffered is written by the final tick."""
        self._closed = True
        log.info("batch processor closed")
