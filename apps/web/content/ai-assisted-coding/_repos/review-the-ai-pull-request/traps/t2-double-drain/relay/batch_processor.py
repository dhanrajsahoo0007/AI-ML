"""Batching processor: buffers accepted events and writes them to the store in batches.

Why: the sync processor makes one store call per event (about 2 ms each), which caps an
instance near 480 events per second. Writing up to `batch_size` events per call amortises
the fixed cost of each call across the whole batch.

Design:
  - submit() validates with relay.events.validate (the same rules as the sync processor)
    and appends the event to an in-memory buffer.
  - When the buffer reaches `batch_size`, submit() flushes. tick() flushes a partial batch
    once its oldest event has waited `flush_interval_ms`. close() drains everything.
  - Each batch is written with relay.retry.call_with_retry: at most `max_attempts`
    attempts with exponential backoff, in place, so per-key order is kept.
  - BatchRejected: the named events are dead-lettered and the rest are written again.
    StoreUnavailable after the last attempt: the batch is dead-lettered. Every accepted
    event ends up in the store or in the dead-letter sink, never nowhere.

Thread safety: `_lock` guards the buffer. A batch is removed from the buffer under that
lock before it is written, so no two flushes can send the same events. `_write_lock` lets
one flush at a time talk to the store, which keeps batches in order. A request thread that
finds a flush already running does not wait: the running flush, or the next tick, writes
what it appended.
"""
from __future__ import annotations

import logging
import threading

from relay.events import Event, validate
from relay.retry import call_with_retry
from relay.store import BatchRejected, StoreUnavailable

log = logging.getLogger("relay")


class BatchProcessor:
    """Buffers events and writes them in batches of up to `config.batch_size`.

    Same interface as SyncProcessor: submit(), tick(), close(), plus start().
    """

    def __init__(self, config, store, clock, dlq, metrics) -> None:
        self._config = config
        self._store = store
        self._clock = clock
        self._dlq = dlq
        self._metrics = metrics
        self._batch_size = config.batch_size
        self._flush_interval_s = config.flush_interval_ms / 1000
        self._lock = threading.Lock()
        self._write_lock = threading.Lock()
        self._buffer: list[tuple[float, Event]] = []  # (accepted_at, event), oldest first
        self._closed = False

    # ------------------------------------------------------------------ lifecycle

    def start(self) -> None:
        """Check that the store can take our batch size. Raises RuntimeError if not."""
        limit = self._store.max_batch()
        if not 1 <= self._batch_size <= limit:
            raise RuntimeError(f"batch_size {self._batch_size} is outside the store limit 1..{limit}")
        log.info("batch processor started: batch_size=%d", self._batch_size)

    @property
    def closed(self) -> bool:
        return self._closed

    @property
    def buffered(self) -> int:
        """Events accepted but not yet handed to the store."""
        with self._lock:
            return len(self._buffer)

    # ------------------------------------------------------------------ intake

    def submit(self, event: Event) -> bool:
        """Accept an event for writing. Returns False if the event is refused."""
        if validate(event) is not None:
            self._metrics.incr("rejected")
            return False
        with self._lock:
            if self._closed:
                return False
            self._buffer.append((self._clock.now(), event))
            full = len(self._buffer) >= self._batch_size
        self._metrics.incr("accepted")
        if full:
            self.flush(block=False)
        return True

    # ------------------------------------------------------------------ output

    def flush(self, block: bool = True) -> int:
        """Write everything in the buffer, one batch at a time. Returns events handled.

        With block=False, return at once if another flush is running; it will pick up
        what is in the buffer.
        """
        if not self._write_lock.acquire(blocking=block):
            return 0
        handled = 0
        try:
            while True:
                with self._lock:
                    taken = self._buffer[: self._batch_size]
                    del self._buffer[: len(taken)]
                if not taken:
                    return handled
                self._write([event for _, event in taken])
                handled += len(taken)
        finally:
            self._write_lock.release()

    def _write(self, batch: list[Event]) -> None:
        """Write one batch. Every event ends up in the store or in the dead-letter sink."""
        pending = list(batch)
        while pending:
            try:
                call_with_retry(
                    lambda: self._store.write_batch(pending),
                    self._clock,
                    attempts=self._config.max_attempts,
                    base=self._config.retry_base_s,
                )
            except BatchRejected as exc:
                bad = set(exc.bad_ids)
                if not bad & {e.id for e in pending}:
                    self._dead_letter(pending, "store_rejected")
                    return
                self._dead_letter([e for e in pending if e.id in bad], "store_rejected")
                pending = [e for e in pending if e.id not in bad]
                continue
            except StoreUnavailable:
                self._dead_letter(pending, "store_unavailable")
                return
            except Exception:
                log.exception("unexpected store error; dead-lettering %d events", len(pending))
                self._dead_letter(pending, "store_error")
                return
            self._metrics.incr("written", len(pending))
            return

    def _dead_letter(self, events: list[Event], reason: str) -> None:
        log.warning("dead-lettering %d events: %s", len(events), reason)
        for event in events:
            self._dlq.record(event, reason)
        self._metrics.incr("dead_lettered", len(events))

    def tick(self) -> None:
        """Flush once the oldest buffered event has waited `flush_interval_ms`."""
        with self._lock:
            due = bool(self._buffer) and self._clock.now() - self._buffer[0][0] >= self._flush_interval_s
        if due:
            self.flush()

    def close(self) -> None:
        """Refuse new events, then write or dead-letter everything already accepted."""
        with self._lock:
            self._closed = True
            remaining = [event for _, event in self._buffer]
        # Write whatever is left, then flush to be sure nothing is still buffered.
        if remaining:
            self._write(remaining)
        self.flush()
        log.info("batch processor closed")
