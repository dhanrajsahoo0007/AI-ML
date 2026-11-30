import unittest
from datetime import timedelta

from fernpay.clock import FixedClock, SystemClock


class TestClocks(unittest.TestCase):
    def test_the_system_clock_gives_an_aware_time_in_utc(self):
        now = SystemClock().now()
        self.assertIsNotNone(now.tzinfo, "SystemClock().now() is naive: it carries no time zone")
        self.assertEqual(now.utcoffset(), timedelta(0))

    def test_the_fixed_clock_stands_still_until_it_is_moved(self):
        clock = FixedClock("2026-05-04T08:30:00+00:00")
        before = clock.now()
        self.assertEqual(clock.now(), before)
        clock.advance(seconds=90)
        self.assertEqual(clock.now() - before, timedelta(seconds=90))


if __name__ == "__main__":
    unittest.main()
