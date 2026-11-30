import unittest
from decimal import Decimal

from courierpay.tracker import PayTracker, UnknownCourier
from tests.support import at


class TestBilling(unittest.TestCase):
    def setUp(self):
        self.t = PayTracker()
        self.t.add_courier("amara", "18.45")
        self.t.add_courier("bodhi", "19.90")

    def test_one_delivery_is_billed_at_the_hourly_rate(self):
        self.assertTrue(self.t.record_delivery("LK-1", "amara", at("09:05"), at("09:45")))
        self.assertEqual(self.t.total_cost(), Decimal("12.30"))

    def test_running_total_adds_every_delivery(self):
        self.t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))  # 40 minutes
        self.t.record_delivery("LK-2", "bodhi", at("10:00"), at("10:30"))  # 30 minutes
        self.t.record_delivery("LK-3", "amara", at("11:00"), at("11:25"))  # 25 minutes
        self.assertEqual(self.t.total_cost(), Decimal("29.94"))

    def test_a_repeated_delivery_id_is_skipped(self):
        self.t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))
        self.assertFalse(self.t.record_delivery("LK-1", "amara", at("09:05"), at("09:45")))
        self.assertEqual(self.t.total_cost(), Decimal("12.30"))

    def test_an_unknown_courier_is_refused(self):
        with self.assertRaises(UnknownCourier):
            self.t.record_delivery("LK-1", "zara", at("09:00"), at("09:30"))

    def test_the_airport_run_is_held_for_ops(self):
        # Changed in part 3: 3 hours 20 minutes is over 3 hours, so it is not billed automatically.
        self.assertTrue(self.t.record_delivery("LK-7", "amara", at("09:00"), at("12:20")))
        self.assertEqual(self.t.total_cost(), Decimal("0.00"))

    def test_a_long_delivery_under_three_hours_is_billed_for_every_minute(self):
        # 2 hours 40 minutes at 18.45 an hour
        self.t.record_delivery("LK-8", "amara", at("09:00"), at("11:40"))
        self.assertEqual(self.t.total_cost(), Decimal("49.20"))


if __name__ == "__main__":
    unittest.main()
