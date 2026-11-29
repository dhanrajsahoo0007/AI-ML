"""Tests for BatchProcessor, against the real fake store: no mocks of the store or the unit."""
import threading
import unittest

from relay.batch_processor import BatchProcessor
from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import Event
from relay.metrics import Metrics
from relay.store import MemoryStore


class Rig:
    def __init__(self, **config):
        self.clock = FakeClock()
        self.store = MemoryStore(self.clock)
        self.dlq = DeadLetterSink()
        self.metrics = Metrics()
        self.proc = BatchProcessor(Config(**config), self.store, self.clock, self.dlq, self.metrics)
        self.proc.start()

    def submit(self, n, key="acct-1", start=0):
        for i in range(start, start + n):
            assert self.proc.submit(Event(f"e{i}", key, i, {"n": i}))


def ids(lo, hi):
    return [f"e{i}" for i in range(lo, hi)]


class TestBatching(unittest.TestCase):
    def test_full_batch_is_one_store_call(self):
        r = Rig(batch_size=10)
        r.submit(10)
        self.assertEqual(r.store.ids(), ids(0, 10))
        self.assertEqual(r.store.batch_sizes, [10])

    def test_partial_batch_waits_then_flushes_on_interval(self):
        r = Rig(batch_size=10, flush_interval_ms=50)
        r.submit(3)
        r.clock.advance(0.04)
        r.proc.tick()
        self.assertEqual(r.store.ids(), [])
        r.clock.advance(0.02)
        r.proc.tick()
        self.assertEqual(r.store.ids(), ids(0, 3))

    def test_invalid_event_is_refused(self):
        r = Rig()
        self.assertFalse(r.proc.submit(Event("e1", "k", 0, {"blob": "x" * 5000})))
        self.assertEqual(r.proc.buffered, 0)


class TestShutdown(unittest.TestCase):
    def test_close_drains_exactly_once_and_refuses_new_events(self):
        r = Rig(batch_size=10)
        r.submit(7)
        r.proc.close()
        self.assertEqual(r.store.ids(), ids(0, 7))
        self.assertFalse(r.proc.submit(Event("late", "k", 0)))


class TestStoreFailures(unittest.TestCase):
    def test_short_outage_is_retried_in_place_and_keeps_order(self):
        r = Rig(batch_size=10)
        r.store.fail_next(1)
        r.submit(20)
        self.assertEqual(r.store.ids(), ids(0, 20))
        self.assertEqual(r.clock.sleeps, [0.05])

    def test_long_outage_dead_letters_after_three_attempts(self):
        r = Rig(batch_size=10)
        r.store.fail_next(100)
        r.submit(10)
        self.assertEqual(r.store.calls, 3)
        self.assertEqual(r.dlq.ids("store_unavailable"), ids(0, 10))

    def test_rejected_events_dead_lettered_and_the_rest_written(self):
        r = Rig(batch_size=10)
        r.store.reject_keys = {"suspended"}
        for i in range(10):
            r.proc.submit(Event(f"e{i}", "suspended" if i in (2, 7) else "ok", i))
        self.assertEqual(r.dlq.ids("store_rejected"), ["e2", "e7"])
        self.assertEqual(r.store.ids(), [f"e{i}" for i in range(10) if i not in (2, 7)])


class TestConcurrency(unittest.TestCase):
    def test_submits_during_a_write_are_written_once(self):
        # A real second thread submits while the first is inside the store call. It either
        # finishes during the write, or waits behind it if writes are serialised.
        r = Rig(batch_size=10)
        threads = []

        def other_thread(batch):
            if not threads:
                t = threading.Thread(target=r.submit, args=(10,), kwargs={"key": "b", "start": 10}, daemon=True)
                threads.append(t)
                t.start()
                t.join(timeout=0.2)

        r.store.on_write = other_thread
        r.submit(10)
        threads[0].join(timeout=5)
        self.assertFalse(threads[0].is_alive(), "deadlock")
        r.proc.close()
        self.assertEqual(sorted(r.store.ids()), sorted(ids(0, 20)))
        self.assertEqual(len(r.store.ids()), 20)


class TestBenchmark(unittest.TestCase):
    def test_default_config_clears_documented_peak(self):
        from relay.bench import run

        self.assertGreaterEqual(run(Config(), 2_000), 9_000)
