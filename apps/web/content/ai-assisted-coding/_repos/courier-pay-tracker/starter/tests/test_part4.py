import unittest
from decimal import Decimal

from courierpay.tracker import PayTracker
from tests.support import at


class TestRateChanges(unittest.TestCase):
    def setUp(self):
        self.t = PayTracker()
        self.t.add_courier("bodhi", "19.90")
        self.t.record_delivery("LK-1", "bodhi", at("10:00"), at("10:30"))  # 9.95

    def test_a_raise_does_not_change_past_charges(self):
        self.t.set_rate("bodhi", "20.60", at("00:00", day=28))
        self.assertEqual(self.t.total_cost(), Decimal("9.95"))
        self.t.record_delivery("LK-2", "bodhi", at("09:00", day=28), at("09:30", day=28))  # 10.30
        self.assertEqual(self.t.total_cost(), Decimal("20.25"))

    def test_a_late_delivery_is_billed_at_the_rate_when_it_started(self):
        self.t.set_rate("bodhi", "20.60", at("00:00", day=28))
        self.t.record_delivery("LK-3", "bodhi", at("18:00"), at("18:30"))  # Friday, sent late
        self.assertEqual(self.t.total_cost(), Decimal("19.90"))


if __name__ == "__main__":
    unittest.main()
