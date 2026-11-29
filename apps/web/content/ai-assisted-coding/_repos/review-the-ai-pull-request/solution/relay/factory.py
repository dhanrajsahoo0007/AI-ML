"""Builds the processor the service runs.

`config.mode` picks it: "batch" (the default) or "sync". The sync processor is kept as the
reference implementation and the fallback.
"""
from __future__ import annotations

import logging

from relay.batch_processor import BatchProcessor
from relay.sync_processor import SyncProcessor

log = logging.getLogger("relay")

MODES = ("batch", "sync")


def make_processor(config, store, clock, dlq, metrics):
    """Return a ready-to-use processor for `config.mode`. Never returns None.

    If the batch processor cannot start, fall back to the sync processor and say so: a
    WARNING log and the `processor_fallback` metric (README, guarantee 8).
    """
    mode = getattr(config, "mode", "sync")
    if mode not in MODES:
        raise ValueError(f"unknown processor mode {mode!r}; expected one of {MODES}")

    if mode == "batch":
        processor = BatchProcessor(config, store, clock, dlq, metrics)
        try:
            processor.start()
        except Exception as exc:
            log.warning("batch processor failed to start (%s); falling back to sync processor", exc)
            metrics.incr("processor_fallback")
        else:
            return processor

    return SyncProcessor(config, store, clock, dlq, metrics)
