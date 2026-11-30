import unittest

from checks.support import assert_money, at, tracker


class TestLongDeliveries(unittest.TestCase):
    def test_over_three_hours_is_not_billed_owed_or_paid(self):
        t = tracker(dario="17.85")
        self.assertIs(t.record_delivery("LK-5", "dario", at("10:00"), at("13:25")), True)
        assert_money(self, t.total_cost(), "0.00")  # ignored, not capped at 3 hours (53.55)
        assert_money(self, t.unpaid_cost(), "0.00")
        assert_money(self, t.pay_up_to(at("18:00")), "0.00")
        assert_money(self, t.total_cost("dario"), "0.00")

    def test_exactly_three_hours_is_billed_one_second_more_is_not(self):
        t = tracker(dario="17.85")
        t.record_delivery("LK-1", "dario", at("08:00"), at("11:00"))
        assert_money(self, t.total_cost(), "53.55")
        t.record_delivery("LK-2", "dario", at("12:00"), at("15:00").replace(second=1))
        assert_money(self, t.total_cost(), "53.55")

    def test_each_delivery_is_judged_on_its_own(self):
        # Four jobs, 4 hours 20 minutes in all; none is over 3 hours, so all are billed.
        t = tracker(dario="17.85")
        for i, (start, end) in enumerate([("09:00", "10:10"), ("10:30", "11:40"), ("12:00", "13:10"),
                                          ("14:00", "14:50")]):
            self.assertIs(t.record_delivery(f"LK-{i}", "dario", at(start), at(end)), True)
        assert_money(self, t.total_cost(), "77.35")  # 3 x 20.825 + 14.875

    def test_other_couriers_are_unaffected(self):
        t = tracker(amara="18.45", dario="17.85")
        t.record_delivery("LK-5", "dario", at("10:00"), at("13:25"))
        t.record_delivery("LK-1", "amara", at("09:05"), at("09:45"))
        assert_money(self, t.total_cost(), "12.30")
        assert_money(self, t.pay_up_to(at("18:00")), "12.30")

    def test_a_long_delivery_still_uses_up_its_id(self):
        t = tracker(dario="17.85")
        t.record_delivery("LK-5", "dario", at("10:00"), at("13:25"))
        # The app re-sends it with a corrected end time: same id, so it is skipped. Ops fixes it by hand.
        self.assertIs(t.record_delivery("LK-5", "dario", at("10:00"), at("10:50")), False)
        assert_money(self, t.total_cost(), "0.00")


if __name__ == "__main__":
    unittest.main()
