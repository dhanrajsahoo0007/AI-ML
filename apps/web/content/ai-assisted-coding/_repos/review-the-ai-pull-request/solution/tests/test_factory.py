"""Tests for processor selection, including the fallback."""
import unittest

from relay.batch_processor import BatchProcessor
from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.factory import make_processor
from relay.metrics import Metrics
from relay.store import MemoryStore
from relay.sync_processor import SyncProcessor


def build(mode, max_batch=50):
    clock, metrics = FakeClock(), Metrics()
    proc = make_processor(Config(mode=mode), MemoryStore(clock, max_batch=max_batch), clock, DeadLetterSink(), metrics)
    return proc, metrics


class TestFactory(unittest.TestCase):
    def test_batch_mode(self):
        proc, metrics = build("batch")
        self.assertIsInstance(proc, BatchProcessor)
        self.assertEqual(metrics.get("processor_fallback"), 0)

    def test_sync_mode(self):
        self.assertIsInstance(build("sync")[0], SyncProcessor)

    def test_falls_back_to_sync_and_says_so(self):
        with self.assertLogs("relay", level="WARNING"):
            proc, metrics = build("batch", max_batch=10)
        self.assertIsInstance(proc, SyncProcessor)
        self.assertEqual(metrics.get("processor_fallback"), 1)

    def test_unknown_mode_is_an_error(self):
        with self.assertRaises(ValueError):
            build("turbo")
