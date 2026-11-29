"""Throughput benchmark on the fake store's cost model. No real time passes.

    python3 -m relay.bench                  # default config
    python3 -m relay.bench --batch-size 40  # try another batch size
    python3 -m relay.bench --mode sync      # the old processor, for comparison

The fake store advances the injected clock by the real store's per-call cost, so
events / elapsed-clock-time is the throughput one instance can sustain against the store.
"""
from __future__ import annotations

import argparse

from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import Event
from relay.factory import make_processor
from relay.metrics import Metrics
from relay.store import MemoryStore


def run(config: Config, n_events: int = 10_000, n_keys: int = 100) -> float:
    """Push n_events through a processor and return events written per second."""
    clock = FakeClock(0.0)
    store = MemoryStore(clock)
    processor = make_processor(config, store, clock, DeadLetterSink(), Metrics())
    start = clock.now()
    for i in range(n_events):
        processor.submit(Event(f"b{i}", f"k{i % n_keys}", i // n_keys, {"i": i}))
    processor.tick()
    elapsed = clock.now() - start
    return len(store.rows) / elapsed if elapsed else 0.0


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--mode", default=None, choices=["batch", "sync"])
    parser.add_argument("--batch-size", type=int, default=None)
    parser.add_argument("--events", type=int, default=10_000)
    args = parser.parse_args(argv)

    config = Config()
    if args.mode:
        config.mode = args.mode
    if args.batch_size:
        config.batch_size = args.batch_size
    eps = run(config, n_events=args.events)
    print(f"mode={config.mode} batch_size={config.batch_size}: {eps:,.0f} events/s per instance")


if __name__ == "__main__":
    main()
