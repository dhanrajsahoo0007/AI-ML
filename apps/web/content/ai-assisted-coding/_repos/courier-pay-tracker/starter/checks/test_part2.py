import unittest

from courierpay.tracker import UnknownCourier
from checks.support import assert_money, at, tracker


def friday():
    t = tracker(amara="18.45", bodhi="19.90")
    t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))  # 12.30
    t.record_delivery("LK-2", "bodhi", at("09:10"), at("09:55"))  # 14.925
    t.record_delivery("LK-3", "bodhi", at("10:20"), at("10:35"))  # 4.975
    return t


class TestPayouts(unittest.TestCase):
    def test_a_run_pays_deliveries_that_ended_by_then_inclusive(self):
        t = friday()
        assert_money(self, t.pay_up_to(at("09:45")), "12.30")  # LK-1 ended exactly at 09:45
        assert_money(self, t.unpaid_cost(), "19.90")

    def test_a_delivery_running_at_the_payout_time_waits_in_full(self):
        t = tracker(amara="18.45")
        t.record_delivery("LK-9", "amara", at("23:30"), at("00:20", day=28))  # 50 minutes: 15.375
        assert_money(self, t.pay_up_to(at("00:00", day=28)), "0.00")
        assert_money(self, t.unpaid_cost(), "15.38")
        assert_money(self, t.pay_up_to(at("00:20", day=28)), "15.38")
        assert_money(self, t.unpaid_cost(), "0.00")

    def test_a_run_is_rounded_once(self):
        t = friday()
        assert_money(self, t.pay_up_to(at("12:00")), "32.20")  # 12.30 + 14.925 + 4.975 exactly

    def test_paying_everything_leaves_exactly_zero(self):
        t = friday()
        t.pay_up_to(at("12:00"))
        assert_money(self, t.unpaid_cost(), "0.00")
        assert_money(self, t.unpaid_cost("bodhi"), "0.00")

    def test_a_run_with_nothing_due_pays_zero(self):
        t = friday()
        t.pay_up_to(at("12:00"))
        assert_money(self, t.pay_up_to(at("12:00")), "0.00")
        assert_money(self, tracker(amara="18.45").pay_up_to(at("12:00")), "0.00")

    def test_payouts_do_not_change_what_was_billed(self):
        t = friday()
        assert_money(self, t.total_cost(), "32.20")
        t.pay_up_to(at("10:00"))
        assert_money(self, t.total_cost(), "32.20")
        assert_money(self, t.total_cost("bodhi"), "19.90")

    def test_unpaid_per_courier(self):
        t = friday()
        t.pay_up_to(at("10:00"))  # pays LK-1 and LK-2
        assert_money(self, t.unpaid_cost("amara"), "0.00")
        assert_money(self, t.unpaid_cost("bodhi"), "4.98")
        with self.assertRaises(UnknownCourier):
            t.unpaid_cost("zara")

    def test_a_repeat_after_a_payout_is_not_billed_again(self):
        t = friday()
        t.pay_up_to(at("12:00"))
        self.assertIs(t.record_delivery("LK-1", "amara", at("09:05"), at("09:45")), False)
        assert_money(self, t.total_cost(), "32.20")
        assert_money(self, t.unpaid_cost(), "0.00")
        assert_money(self, t.pay_up_to(at("18:00")), "0.00")

    def test_a_delivery_recorded_after_a_run_waits_for_the_next_run(self):
        t = friday()
        t.pay_up_to(at("12:00"))
        t.record_delivery("LK-4", "amara", at("10:00"), at("10:40"))  # ended before the run, sent late
        assert_money(self, t.unpaid_cost(), "12.30")
        assert_money(self, t.pay_up_to(at("12:00")), "12.30")


if __name__ == "__main__":
    unittest.main()
