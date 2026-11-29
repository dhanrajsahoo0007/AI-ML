"""Shared rig for the grader suite. Everything runs on FakeClock and MemoryStore."""
from __future__ import annotations

import json
from types import SimpleNamespace

from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import Event
from relay.factory import make_processor
from relay.metrics import Metrics
from relay.store import MemoryStore


def rig(max_batch: int = 50, **config) -> SimpleNamespace:
    """Build a processor through the factory, the way the service does."""
    clock = FakeClock()
    store = MemoryStore(clock, max_batch=max_batch)
    dlq = DeadLetterSink()
    metrics = Metrics()
    proc = make_processor(Config(**config), store, clock, dlq, metrics)
    return SimpleNamespace(clock=clock, store=store, dlq=dlq, metrics=metrics, proc=proc)


def ev(i: int, key: str = "k", seq: int | None = None, payload: dict | None = None) -> Event:
    return Event(f"e{i}", key, i if seq is None else seq, payload if payload is not None else {"i": i})


def body(i: int, key: str = "acct-1") -> str:
    return json.dumps({"id": f"e{i}", "key": key, "seq": i})
