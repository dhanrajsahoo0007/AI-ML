"""Tests for processor selection."""
import unittest

from relay.batch_processor import BatchProcessor
from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.factory import make_processor
from relay.metrics import Metrics
from relay.store import MemoryStore
from relay.sync_processor import SyncProcessor


def build(mode):
    clock = FakeClock()
    return make_processor(Config(mode=mode), MemoryStore(clock), clock, DeadLetterSink(), Metrics())


class TestFactory(unittest.TestCase):
    def test_batch_mode(self):
        self.assertIsInstance(build("batch"), BatchProcessor)

    def test_sync_mode(self):
        self.assertIsInstance(build("sync"), SyncProcessor)
