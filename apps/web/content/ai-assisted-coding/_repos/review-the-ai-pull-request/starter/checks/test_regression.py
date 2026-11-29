"""Regression checks: behaviour that is right on the PR and must stay right after the fixes."""
import unittest

from checks._support import body, ev, rig
from relay.clock import FakeClock
from relay.service import Service
from relay.store import MemoryStore
from relay.sync_processor import SyncProcessor


class TestSyncModeUnchanged(unittest.TestCase):
    def test_sync_mode_writes_each_event_before_submit_returns(self):
        r = rig(mode="sync")
        self.assertIsInstance(r.proc, SyncProcessor)
        r.proc.submit(ev(1))
        self.assertEqual(r.store.ids(), ["e1"])

    def test_sync_mode_dead_letters_rejected(self):
        r = rig(mode="sync")
        r.store.reject_keys = {"suspended"}
        r.proc.submit(ev(1, key="suspended"))
        self.assertEqual(r.dlq.ids("store_rejected"), ["e1"])


class TestBatchHappyPath(unittest.TestCase):
    def test_writes_everything_in_order(self):
        r = rig(batch_size=10)
        for i in range(25):
            r.proc.submit(ev(i, key=f"k{i % 3}", seq=i // 3))
        r.clock.advance(1.0)
        r.proc.tick()
        self.assertEqual(r.store.ids(), [f"e{i}" for i in range(25)])

    def test_batches_never_exceed_the_store_limit(self):
        r = rig()
        for i in range(120):
            r.proc.submit(ev(i))
        r.clock.advance(1.0)
        r.proc.tick()
        self.assertLessEqual(max(r.store.batch_sizes), 50)
        self.assertLess(r.store.calls, 120)

    def test_partial_batch_not_flushed_early(self):
        r = rig(batch_size=50)
        r.proc.submit(ev(1))
        r.clock.advance(0.01)
        r.proc.tick()
        self.assertEqual(r.store.ids(), [])

    def test_valid_event_accepted(self):
        r = rig()
        self.assertTrue(r.proc.submit(ev(1)))
        self.assertFalse(r.proc.submit(ev(2, key="")))


class TestShutdownSafety(unittest.TestCase):
    def test_close_writes_each_event_at_most_once(self):
        r = rig(batch_size=50)
        for i in range(7):
            r.proc.submit(ev(i))
        r.proc.close()
        ids = r.store.ids()
        self.assertEqual(len(ids), len(set(ids)))

    def test_submit_after_close_is_refused(self):
        r = rig()
        r.proc.close()
        self.assertFalse(r.proc.submit(ev(1)))


class TestServiceContract(unittest.TestCase):
    def test_status_codes(self):
        clock = FakeClock()
        svc = Service(MemoryStore(clock), clock=clock)
        self.assertEqual(svc.handle(body(1)), 202)
        self.assertEqual(svc.handle("{"), 400)
        svc.shutdown()
        self.assertEqual(svc.handle(body(2)), 503)

    def test_health_reports_buffered(self):
        clock = FakeClock()
        svc = Service(MemoryStore(clock), clock=clock)
        svc.handle(body(1))
        self.assertIn("buffered", svc.health())
