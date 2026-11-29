import unittest

from relay.clock import FakeClock
from relay.events import Event
from relay.store import BatchRejected, MemoryStore, StoreUnavailable


def ev(i, key="k"):
    return Event(f"e{i}", key, i)


class TestMemoryStore(unittest.TestCase):
    def test_cost_model_advances_the_clock(self):
        clock = FakeClock(0.0)
        store = MemoryStore(clock)
        store.write_batch([ev(i) for i in range(10)])
        self.assertAlmostEqual(clock.now(), 0.002 + 10 * 0.00005)

    def test_limit(self):
        store = MemoryStore(FakeClock())
        with self.assertRaises(ValueError):
            store.write_batch([ev(i) for i in range(51)])
        self.assertEqual(store.rows, [])

    def test_unavailable_writes_nothing(self):
        store = MemoryStore(FakeClock())
        store.fail_next(1)
        with self.assertRaises(StoreUnavailable):
            store.write_batch([ev(1)])
        store.write_batch([ev(2)])
        self.assertEqual(store.ids(), ["e2"])

    def test_rejection_writes_nothing_and_names_ids(self):
        store = MemoryStore(FakeClock())
        store.reject_keys = {"bad"}
        with self.assertRaises(BatchRejected) as cm:
            store.write_batch([ev(1), ev(2, "bad"), ev(3)])
        self.assertEqual(cm.exception.bad_ids, ["e2"])
        self.assertEqual(store.rows, [])
