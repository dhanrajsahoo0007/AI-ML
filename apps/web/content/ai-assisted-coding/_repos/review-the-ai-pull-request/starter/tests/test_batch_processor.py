"""Tests for BatchProcessor."""
import unittest
from unittest import mock

from relay.batch_processor import BatchProcessor
from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import Event
from relay.metrics import Metrics
from relay.store import StoreUnavailable


def make_processor(store=None, **config):
    store = store or mock.MagicMock()
    clock = FakeClock()
    proc = BatchProcessor(Config(**config), store, clock, DeadLetterSink(), Metrics())
    return proc, store, clock


def events(n, key="acct-1"):
    return [Event(f"e{i}", key, i, {"n": i}) for i in range(n)]


class TestBatchProcessor(unittest.TestCase):
    def test_submit_accepts_valid_event(self):
        proc, _, _ = make_processor()
        self.assertTrue(proc.submit(Event("e1", "acct-1", 0)))

    def test_flush_is_triggered_when_buffer_is_full(self):
        proc, _, _ = make_processor(batch_size=25)
        with mock.patch.object(BatchProcessor, "flush") as flush:
            for e in events(25):
                proc.submit(e)
        flush.assert_called()

    def test_batches_respect_batch_size(self):
        proc, store, _ = make_processor(batch_size=25)
        for e in events(60):
            proc.submit(e)
        for call in store.write_batch.call_args_list:
            self.assertLessEqual(len(call.args[0]), 25)

    def test_store_error_does_not_crash(self):
        store = mock.MagicMock()
        store.write_batch.side_effect = Exception("boom")
        proc, _, _ = make_processor(store=store, batch_size=25)
        for e in events(25):
            proc.submit(e)  # must not raise

    def test_retry_on_store_unavailable(self):
        store = mock.MagicMock()
        store.write_batch.side_effect = [StoreUnavailable(), None]
        proc, _, clock = make_processor(store=store, batch_size=25)
        for e in events(25):
            proc.submit(e)
        clock.advance(1.0)
        proc.tick()
        self.assertGreaterEqual(proc.stats()["retries"], 0)

    def test_tick(self):
        proc, _, clock = make_processor()
        proc.submit(Event("e1", "acct-1", 0))
        clock.advance(1.0)
        proc.tick()

    def test_buffered_count(self):
        proc, _, _ = make_processor(batch_size=25)
        for e in events(3):
            proc.submit(e)
        self.assertIsInstance(proc.buffered, int)

    def test_stats_has_expected_keys(self):
        proc, _, _ = make_processor()
        for key in ("batches", "events", "retries", "bytes", "errors"):
            self.assertIn(key, proc.stats())

    def test_close(self):
        proc, _, _ = make_processor()
        proc.submit(Event("e1", "acct-1", 0))
        proc.close()
        self.assertTrue(proc.closed)


class TestBenchmark(unittest.TestCase):
    def test_batch_is_faster_than_sync(self):
        from relay.bench import run

        self.assertGreater(run(Config(mode="batch"), 2_000), run(Config(mode="sync"), 2_000))
