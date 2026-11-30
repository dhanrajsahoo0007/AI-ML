import unittest
from datetime import datetime
from decimal import Decimal

from courierpay.tracker import UnknownCourier
from checks.support import assert_money, at, tracker


class TestBilling(unittest.TestCase):
    def test_one_delivery_at_the_hourly_rate(self):
        t = tracker(amara="18.45")
        self.assertIs(t.record_delivery("LK-1", "amara", at("09:05"), at("09:45")), True)
        assert_money(self, t.total_cost(), "12.30")

    def test_pay_is_by_the_second(self):
        t = tracker(amara="18.45")
        t.record_delivery("LK-1", "amara", at("11:02"), at("11:39"))  # 37 minutes: 11.3775
        assert_money(self, t.total_cost(), "11.38")
        t2 = tracker(amara="18.45")
        t2.record_delivery("LK-2", "amara", at("09:00"), at("09:00").replace(second=1))  # 0.005125
        assert_money(self, t2.total_cost(), "0.01")

    def test_rates_may_be_given_as_decimal(self):
        t = tracker()
        t.add_courier("amara", Decimal("18.45"))
        t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))
        assert_money(self, t.total_cost(), "12.30")

    def test_two_deliveries_that_make_one_hour_cost_one_hours_pay(self):
        # 45 and 15 minutes at 19.90: exactly 14.925 + 4.975 = 19.90. Rounding each first gives 19.91.
        t = tracker(bodhi="19.90")
        t.record_delivery("LK-1", "bodhi", at("09:10"), at("09:55"))
        t.record_delivery("LK-2", "bodhi", at("10:20"), at("10:35"))
        assert_money(self, t.total_cost(), "19.90")

    def test_a_delivery_worth_exactly_half_a_cent_more_rounds_up(self):
        t = tracker(bodhi="19.90")
        t.record_delivery("LK-1", "bodhi", at("10:20"), at("10:35"))  # exactly 4.975
        assert_money(self, t.total_cost(), "4.98")

    def test_the_total_is_rounded_once_over_many_deliveries(self):
        # Twelve 15-minute jobs at 21.30 are 5.325 each: 63.90 in all, not 12 x 5.33 = 63.96.
        t = tracker(cleo="21.30")
        for i in range(12):
            start = at(f"{8 + i:02d}:00")
            t.record_delivery(f"LK-{i}", "cleo", start, start.replace(minute=15))
        assert_money(self, t.total_cost(), "63.90")

    def test_each_courier_total_is_rounded_once_and_so_is_the_grand_total(self):
        t = tracker(amara="18.45", bodhi="19.90")
        t.record_delivery("LK-1", "amara", at("09:00"), at("09:25"))  # 7.6875
        t.record_delivery("LK-2", "amara", at("10:00"), at("10:25"))  # 7.6875
        t.record_delivery("LK-3", "bodhi", at("10:20"), at("10:35"))  # 4.975
        assert_money(self, t.total_cost("amara"), "15.38")
        assert_money(self, t.total_cost("bodhi"), "4.98")
        assert_money(self, t.total_cost(), "20.35")  # not 15.38 + 4.98

    def test_a_repeated_id_is_skipped_whatever_it_carries(self):
        t = tracker(amara="18.45", bodhi="19.90")
        t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))
        self.assertIs(t.record_delivery("LK-1", "amara", at("09:05"), at("09:45")), False)
        self.assertIs(t.record_delivery("LK-1", "bodhi", at("13:00"), at("14:00")), False)
        assert_money(self, t.total_cost(), "12.30")
        assert_money(self, t.total_cost("bodhi"), "0.00")

    def test_a_delivery_that_ends_when_it_starts_costs_nothing(self):
        t = tracker(amara="18.45")
        self.assertIs(t.record_delivery("LK-1", "amara", at("09:05"), at("09:05")), True)
        assert_money(self, t.total_cost(), "0.00")

    def test_an_empty_tracker_owes_nothing(self):
        assert_money(self, tracker(amara="18.45").total_cost(), "0.00")


class TestRefusals(unittest.TestCase):
    def test_a_delivery_that_ends_before_it_starts_is_refused(self):
        t = tracker(amara="18.45")
        with self.assertRaises(ValueError):
            t.record_delivery("LK-1", "amara", at("10:30"), at("10:00"))
        assert_money(self, t.total_cost(), "0.00")
        # The refused delivery did not use up its id: the corrected one is billed.
        self.assertIs(t.record_delivery("LK-1", "amara", at("10:00"), at("10:30")), True)
        assert_money(self, t.total_cost(), "9.23")

    def test_unknown_couriers_are_refused(self):
        t = tracker(amara="18.45")
        with self.assertRaises(UnknownCourier):
            t.record_delivery("LK-1", "zara", at("09:00"), at("09:30"))
        with self.assertRaises(UnknownCourier):
            t.total_cost("zara")
        self.assertTrue(issubclass(UnknownCourier, KeyError))

    def test_registering_a_courier_twice_is_refused(self):
        t = tracker(amara="18.45")
        with self.assertRaises(ValueError):
            t.add_courier("amara", "19.00")

    def test_times_without_an_offset_are_refused(self):
        t = tracker(amara="18.45")
        with self.assertRaises(ValueError):
            t.record_delivery("LK-1", "amara", datetime(2026, 3, 27, 9, 0), datetime(2026, 3, 27, 9, 30))


if __name__ == "__main__":
    unittest.main()
