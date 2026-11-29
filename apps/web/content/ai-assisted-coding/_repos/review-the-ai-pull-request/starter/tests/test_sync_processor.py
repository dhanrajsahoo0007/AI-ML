import unittest

from relay.clock import FakeClock
from relay.config import Config
from relay.deadletter import DeadLetterSink
from relay.events import Event
from relay.metrics import Metrics
from relay.store import MemoryStore
from relay.sync_processor import SyncProcessor


def build(**store_kw):
    clock = FakeClock()
    store = MemoryStore(clock, **store_kw)
    dlq = DeadLetterSink()
    proc = SyncProcessor(Config(), store, clock, dlq, Metrics())
    return proc, store, dlq, clock


class TestSyncProcessor(unittest.TestCase):
    def test_writes_in_order(self):
        proc, store, _, _ = build()
        for i in range(5):
            self.assertTrue(proc.submit(Event(f"e{i}", "k", i)))
        self.assertEqual(store.ids(), ["e0", "e1", "e2", "e3", "e4"])

    def test_invalid_is_refused(self):
        proc, store, dlq, _ = build()
        self.assertFalse(proc.submit(Event("e1", "", 0)))
        self.assertEqual(store.rows, [])
        self.assertEqual(dlq.entries, [])

    def test_retries_then_dead_letters(self):
        proc, store, dlq, clock = build()
        store.fail_next(3)
        self.assertTrue(proc.submit(Event("e1", "k", 0)))
        self.assertEqual(dlq.ids("store_unavailable"), ["e1"])
        self.assertEqual(clock.sleeps, [0.05, 0.1])

    def test_rejected_goes_to_dead_letter(self):
        proc, store, dlq, _ = build()
        store.reject_keys = {"suspended"}
        self.assertTrue(proc.submit(Event("e1", "suspended", 0)))
        self.assertEqual(dlq.ids("store_rejected"), ["e1"])

    def test_closed_refuses(self):
        proc, _, _, _ = build()
        proc.close()
        self.assertFalse(proc.submit(Event("e1", "k", 0)))
