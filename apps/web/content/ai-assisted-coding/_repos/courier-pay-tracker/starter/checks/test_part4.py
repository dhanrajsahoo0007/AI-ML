import unittest

from courierpay.tracker import UnknownCourier
from checks.support import assert_money, at, tracker

SATURDAY = at("00:00", day=28)


class TestRateAtStart(unittest.TestCase):
    def test_a_delivery_across_a_rate_change_is_billed_at_the_rate_when_it_started(self):
        t = tracker(amara="18.45")
        t.set_rate("amara", "19.20", SATURDAY)
        t.record_delivery("LK-1", "amara", at("23:30"), at("00:20", day=28))  # 50 minutes at 18.45
        assert_money(self, t.total_cost(), "15.38")

    def test_the_effective_time_is_inclusive(self):
        t = tracker(amara="18.45")
        t.set_rate("amara", "19.20", SATURDAY)
        t.record_delivery("LK-1", "amara", SATURDAY, at("00:30", day=28))  # 30 minutes at 19.20
        assert_money(self, t.total_cost(), "9.60")

    def test_a_raise_dated_tomorrow_does_not_touch_todays_work(self):
        t = tracker(bodhi="19.90")
        t.set_rate("bodhi", "20.60", SATURDAY)
        t.record_delivery("LK-1", "bodhi", at("10:00"), at("10:30"))
        assert_money(self, t.total_cost(), "9.95")

    def test_changes_that_arrive_out_of_order(self):
        t = tracker(bodhi="19.90")
        t.set_rate("bodhi", "20.60", at("12:00", day=28))
        t.set_rate("bodhi", "20.10", at("06:00", day=28))
        t.record_delivery("LK-1", "bodhi", at("08:00", day=28), at("08:30", day=28))  # 20.10: 10.05
        t.record_delivery("LK-2", "bodhi", at("13:00", day=28), at("13:30", day=28))  # 20.60: 10.30
        t.record_delivery("LK-3", "bodhi", at("10:00"), at("10:20"))  # Friday, 19.90: 6.6333...
        assert_money(self, t.total_cost(), "26.98")

    def test_two_changes_at_the_same_time_the_later_call_wins(self):
        t = tracker(bodhi="19.90")
        t.set_rate("bodhi", "20.60", SATURDAY)
        t.set_rate("bodhi", "20.40", SATURDAY)
        t.record_delivery("LK-1", "bodhi", at("09:00", day=28), at("09:30", day=28))
        assert_money(self, t.total_cost(), "10.20")

    def test_offsets_are_compared_as_instants(self):
        t = tracker(amara="18.45")
        t.set_rate("amara", "19.20", at("09:00"))  # 09:00 UTC
        t.record_delivery("LK-1", "amara", at("09:30", offset="+01:00"), at("10:00", offset="+01:00"))
        assert_money(self, t.total_cost(), "9.23")  # started 08:30 UTC: before the change

    def test_set_rate_for_an_unknown_courier_is_refused(self):
        with self.assertRaises(UnknownCourier):
            tracker(amara="18.45").set_rate("zara", "19.00", SATURDAY)


class TestPastChargesNeverChange(unittest.TestCase):
    def cleo_on_friday(self):
        t = tracker(cleo="21.30")
        t.record_delivery("LK-1", "cleo", at("09:30"), at("10:15"))  # 15.975
        t.record_delivery("LK-2", "cleo", at("16:00"), at("16:45"))  # 15.975
        return t

    def test_a_forward_raise_leaves_earlier_charges_alone(self):
        t = self.cleo_on_friday()
        t.set_rate("cleo", "22.40", SATURDAY)
        assert_money(self, t.total_cost(), "31.95")

    def test_a_back_dated_raise_leaves_recorded_charges_alone(self):
        t = self.cleo_on_friday()
        t.set_rate("cleo", "22.40", at("12:00"))  # back-dated to Friday noon, after LK-2 was billed
        assert_money(self, t.total_cost(), "31.95")
        assert_money(self, t.unpaid_cost(), "31.95")
        assert_money(self, t.pay_up_to(SATURDAY), "31.95")

    def test_a_back_dated_raise_applies_to_deliveries_recorded_after_it(self):
        t = self.cleo_on_friday()
        t.set_rate("cleo", "22.40", at("12:00"))
        t.record_delivery("LK-3", "cleo", at("14:00"), at("14:45"))  # sent late: 22.40, 16.80
        t.record_delivery("LK-4", "cleo", at("11:00"), at("11:15"))  # before noon: 21.30, 5.325
        assert_money(self, t.total_cost(), "54.08")  # 31.95 + 16.80 + 5.325 = 54.075

    def test_paid_charges_and_later_runs_ignore_a_back_dated_raise(self):
        t = self.cleo_on_friday()
        assert_money(self, t.pay_up_to(SATURDAY), "31.95")
        t.set_rate("cleo", "22.40", at("06:00"))
        assert_money(self, t.total_cost(), "31.95")
        assert_money(self, t.total_cost("cleo"), "31.95")
        assert_money(self, t.unpaid_cost(), "0.00")
        assert_money(self, t.pay_up_to(at("12:00", day=28)), "0.00")


if __name__ == "__main__":
    unittest.main()
