import unittest
from decimal import Decimal

from courierpay.tracker import PayTracker
from tests.support import at


class TestLongDeliveries(unittest.TestCase):
    def test_a_delivery_over_three_hours_is_not_billed(self):
        t = PayTracker()
        t.add_courier("dario", "17.85")
        self.assertTrue(t.record_delivery("LK-9", "dario", at("10:00"), at("13:25")))
        self.assertEqual(t.total_cost(), Decimal("0.00"))
        self.assertEqual(t.unpaid_cost(), Decimal("0.00"))


if __name__ == "__main__":
    unittest.main()
