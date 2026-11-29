"""The HTTP-facing entry point. The web layer calls handle() per request and tick() every 10 ms."""
from __future__ import annotations

import logging

from relay.clock import SystemClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import parse
from relay.factory import make_processor
from relay.metrics import Metrics

log = logging.getLogger("relay")

ACCEPTED, BAD_REQUEST, UNAVAILABLE = 202, 400, 503


class Service:
    def __init__(self, store, config: Config | None = None, clock=None, dlq=None, metrics=None) -> None:
        self.config = config or Config()
        self.clock = clock or SystemClock()
        self.dlq = dlq or DeadLetterSink()
        self.metrics = metrics or Metrics()
        self.store = store
        self.processor = make_processor(self.config, store, self.clock, self.dlq, self.metrics)
        self._stopping = False

    def handle(self, raw: str) -> int:
        """Return the HTTP status for one request body."""
        if self._stopping:
            return UNAVAILABLE
        try:
            event = parse(raw)
        except ValueError as exc:
            self.metrics.incr("bad_request")
            log.info("bad request: %s", exc)
            return BAD_REQUEST
        return ACCEPTED if self.processor.submit(event) else BAD_REQUEST

    def tick(self) -> None:
        self.processor.tick()

    def shutdown(self) -> None:
        """Stop taking requests, then let the processor finish."""
        self._stopping = True
        self.processor.close()

    def health(self) -> dict:
        """Status for the load balancer and dashboards.

        `buffered` is the number of accepted events not yet written; it is always 0 for the
        sync processor.
        """
        return {
            "processor": type(self.processor).__name__,
            "stopping": self._stopping,
            "buffered": getattr(self.processor, "buffered", 0),
            "metrics": self.metrics.snapshot(),
        }
