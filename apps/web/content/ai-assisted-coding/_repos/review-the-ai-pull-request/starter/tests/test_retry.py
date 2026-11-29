import unittest

from relay.clock import FakeClock
from relay.retry import backoff_delays, call_with_retry
from relay.store import StoreUnavailable


class TestRetry(unittest.TestCase):
    def test_delays(self):
        self.assertEqual(backoff_delays(3, 0.05), [0.05, 0.1])
        self.assertEqual(backoff_delays(6, 0.5), [0.5, 1.0, 1.0, 1.0, 1.0])

    def test_succeeds_after_one_failure(self):
        clock, calls = FakeClock(), []

        def fn():
            calls.append(1)
            if len(calls) == 1:
                raise StoreUnavailable()
            return "ok"

        self.assertEqual(call_with_retry(fn, clock), "ok")
        self.assertEqual(clock.sleeps, [0.05])

    def test_gives_up(self):
        clock, calls = FakeClock(), []

        def fn():
            calls.append(1)
            raise StoreUnavailable()

        with self.assertRaises(StoreUnavailable):
            call_with_retry(fn, clock, attempts=3)
        self.assertEqual(len(calls), 3)
        self.assertEqual(clock.sleeps, [0.05, 0.1])

    def test_other_errors_are_not_retried(self):
        calls = []

        def fn():
            calls.append(1)
            raise KeyError("x")

        with self.assertRaises(KeyError):
            call_with_retry(fn, FakeClock())
        self.assertEqual(len(calls), 1)
