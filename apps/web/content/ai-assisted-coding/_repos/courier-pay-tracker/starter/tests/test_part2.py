import unittest
from decimal import Decimal

from courierpay.tracker import PayTracker
from tests.support import at


class TestPayouts(unittest.TestCase):
    def setUp(self):
        self.t = PayTracker()
        self.t.add_courier("amara", "18.45")
        self.t.add_courier("bodhi", "19.90")
        self.t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))  # 12.30
        self.t.record_delivery("LK-2", "bodhi", at("10:00"), at("10:30"))  # 9.95

    def test_a_payout_pays_the_work_done(self):
        self.assertEqual(self.t.pay_up_to(at("12:00")), Decimal("22.25"))
        self.assertEqual(self.t.unpaid_cost(), Decimal("0.00"))

    def test_work_after_the_payout_time_stays_unpaid(self):
        self.t.record_delivery("LK-3", "amara", at("13:00"), at("13:40"))  # 12.30
        self.assertEqual(self.t.pay_up_to(at("12:00")), Decimal("22.25"))
        self.assertEqual(self.t.unpaid_cost(), Decimal("12.30"))
        self.assertEqual(self.t.total_cost(), Decimal("34.55"))


if __name__ == "__main__":
    unittest.main()
