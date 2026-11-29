"""Builds the processor the service runs.

`config.mode` picks it: "batch" (the default) or "sync". The sync processor is kept as the
reference implementation and for rollback.
"""
from __future__ import annotations

import logging

from relay.batch_processor import BatchProcessor
from relay.sync_processor import SyncProcessor

log = logging.getLogger("relay")

MODES = ("batch", "sync")


def make_processor(config, store, clock, dlq, metrics):
    """Return a ready-to-use processor for `config.mode`."""
    mode = getattr(config, "mode", "sync")
    if mode not in MODES:
        raise ValueError(f"unknown processor mode {mode!r}; expected one of {MODES}")

    if mode == "batch":
        try:
            processor = BatchProcessor(config, store, clock, dlq, metrics)
            processor.start()
        except Exception:
            # Never let a bad batch configuration crash startup.
            log.exception("batch processor failed to start")
            return None
        return processor

    return SyncProcessor(config, store, clock, dlq, metrics)
