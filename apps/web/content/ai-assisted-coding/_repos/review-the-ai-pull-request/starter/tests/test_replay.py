import unittest

from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import Event
from relay.metrics import Metrics
from relay.replay import replay
from relay.store import MemoryStore
from relay.sync_processor import SyncProcessor


class TestReplay(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.store = MemoryStore(self.clock)
        self.sink = DeadLetterSink()
        self.proc = SyncProcessor(Config(), self.store, self.clock, DeadLetterSink(), Metrics())

    def test_replays_retryable_in_per_key_order(self):
        self.sink.record(Event("e2", "a", 2), "store_unavailable")
        self.sink.record(Event("e9", "b", 1), "store_unavailable")
        self.sink.record(Event("e1", "a", 1), "store_unavailable")
        report = replay(self.sink, self.proc)
        self.assertEqual(self.store.ids(), ["e1", "e2", "e9"])
        self.assertEqual(report.summary(), "replayed 3, refused 0, skipped 0")
        self.assertEqual(self.sink.entries, [])

    def test_rejected_are_skipped_and_kept(self):
        self.sink.record(Event("e1", "a", 1), "store_rejected")
        report = replay(self.sink, self.proc)
        self.assertEqual(report.skipped, ["e1"])
        self.assertEqual(self.sink.ids(), ["e1"])

    def test_refuses_unsafe_reasons(self):
        with self.assertRaises(ValueError):
            replay(self.sink, self.proc, reasons={"store_rejected"})
