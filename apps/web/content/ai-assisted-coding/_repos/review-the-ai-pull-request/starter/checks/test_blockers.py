"""Grader checks for the blockers. Each fails on the PR as opened."""
import threading
import unittest

from checks._support import body, ev, rig
from relay.clock import FakeClock
from relay.service import Service
from relay.store import MemoryStore
from relay.sync_processor import SyncProcessor

PEAK_EVENTS_PER_S = 9_000  # README, "Operating facts"


class TestFallback(unittest.TestCase):
    """README guarantee 8: a processor that cannot start falls back to sync, visibly."""

    def test_falls_back_to_sync_when_batch_cannot_start(self):
        r = rig(max_batch=5)  # the default batch size does not fit this store
        self.assertIsInstance(r.proc, SyncProcessor)

    def test_fallback_is_counted_and_logged(self):
        with self.assertLogs("relay", level="WARNING") as logs:
            r = rig(max_batch=5)
        self.assertEqual(r.metrics.get("processor_fallback"), 1)
        self.assertTrue(any("sync" in line.lower() for line in logs.output), logs.output)

    def test_service_still_serves_after_fallback(self):
        clock = FakeClock()
        store = MemoryStore(clock, max_batch=5)
        svc = Service(store, clock=clock)
        self.assertEqual(svc.handle(body(1)), 202)
        svc.shutdown()
        self.assertEqual(store.ids(), ["e1"])


class TestCapacity(unittest.TestCase):
    """The README peak is 9,000 events/s per instance. Measured on the injected clock."""

    def test_sustains_documented_peak(self):
        r = rig()
        start = r.clock.now()
        for i in range(PEAK_EVENTS_PER_S):
            r.proc.submit(ev(i, key=f"k{i % 100}", seq=i // 100))
        r.proc.close()
        elapsed = r.clock.now() - start
        self.assertEqual(len(r.store.rows), PEAK_EVENTS_PER_S)
        self.assertLessEqual(
            elapsed, 1.0,
            f"one second of peak traffic took {elapsed:.3f}s of store time "
            f"({PEAK_EVENTS_PER_S / elapsed:,.0f} events/s)",
        )


class TestStoreRejection(unittest.TestCase):
    """BatchRejected writes nothing and names the bad ids (README, the event store)."""

    def setUp(self):
        self.r = rig(batch_size=10)
        self.r.store.reject_keys = {"suspended"}
        for i in range(10):
            self.r.proc.submit(ev(i, key="suspended" if i == 4 else "good"))
        self.r.proc.close()

    def test_good_events_in_a_rejected_batch_are_written(self):
        self.assertEqual(sorted(self.r.store.ids()), sorted(f"e{i}" for i in range(10) if i != 4))

    def test_rejected_event_is_dead_lettered(self):
        self.assertEqual(self.r.dlq.ids("store_rejected"), ["e4"])


class TestShutdown(unittest.TestCase):
    """README guarantee 7: close() returns only after everything accepted is written."""

    def test_close_drains_the_buffer(self):
        r = rig(batch_size=50)
        for i in range(7):
            self.assertTrue(r.proc.submit(ev(i)))
        r.proc.close()
        self.assertEqual(r.store.ids(), [f"e{i}" for i in range(7)])


class TestConcurrentFlush(unittest.TestCase):
    """A second request thread submits while the first thread is inside the store call.

    The store's on_write hook starts a real thread that submits 10 events, then waits up
    to 0.2 s for it. A lock-free design lets that thread finish during the write. A design
    that serialises writes with a lock blocks it until the write returns; the hook then
    lets the write finish and the test joins the thread afterwards. The 0.2 s real wait
    happens only for serialised designs. Only the outcome is asserted: nothing written
    twice, nothing lost, per-key order kept.
    """

    IN_WRITE_WAIT_S = 0.2
    FINAL_WAIT_S = 5.0

    def test_flush_overlapping_a_write_loses_and_duplicates_nothing(self):
        r = rig(batch_size=10)
        threads, errors = [], []

        def second_thread():
            try:
                for i in range(100, 110):
                    r.proc.submit(ev(i, key="b"))
            except BaseException as exc:  # surface it in the test, not on stderr
                errors.append(exc)

        def another_thread_submits(batch):
            if threads:
                return
            t = threading.Thread(target=second_thread, daemon=True)
            threads.append(t)
            t.start()
            t.join(timeout=self.IN_WRITE_WAIT_S)  # still alive: blocked behind the writer, fine

        r.store.on_write = another_thread_submits
        for i in range(10):
            r.proc.submit(ev(i, key="a"))
        self.assertTrue(threads, "the store was never called")
        threads[0].join(timeout=self.FINAL_WAIT_S)
        self.assertFalse(threads[0].is_alive(), "deadlock: a submit that arrived during a store write never returned")
        self.assertEqual(errors, [])
        r.store.on_write = None
        _close_or_fail(self, r.proc)

        ids = r.store.ids()
        self.assertEqual(len(ids), len(set(ids)), f"written twice: {sorted(i for i in set(ids) if ids.count(i) > 1)}")
        expected = [f"e{i}" for i in list(range(10)) + list(range(100, 110))]
        self.assertEqual(sorted(ids), sorted(expected), "events lost")
        for key in ("a", "b"):
            seqs = [e.seq for e in r.store.rows if e.key == key]
            self.assertEqual(seqs, sorted(seqs), f"order broken for key {key}")


def _close_or_fail(test, proc, timeout=5.0):
    """close() on a helper thread, so a close that deadlocks fails instead of hanging."""
    t = threading.Thread(target=proc.close, daemon=True)
    t.start()
    t.join(timeout)
    test.assertFalse(t.is_alive(), "deadlock: close() never returned")
