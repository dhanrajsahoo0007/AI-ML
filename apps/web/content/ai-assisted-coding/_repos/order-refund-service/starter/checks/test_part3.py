"""Part 3: partial refunds, exact money, and a cap on the whole order that payments enforces too."""
import unittest
from decimal import Decimal

from kettle.support import Ticket
from checks.rig import order, refunded, refunds, rig, trace


def ticket(s, ticket_id, order_id, **claim):
    return s.support.handle_ticket(Ticket(ticket_id, order_id, **claim))


class TestAmounts(unittest.TestCase):
    def test_wrong_items_get_half_their_price_rounded_once(self):
        s = rig(order("K-700", [("tea", "3.45", 1), ("cake", "3.45", 1), ("soup", "8.00", 1)]))
        result = ticket(s, "T-1", "K-700", wrong={"tea": 1, "cake": 1})
        # 50% of 6.90 is 3.45. Rounding each item first gives 1.73 + 1.73 = 3.46.
        self.assertEqual((result.action, result.rule, result.amount), ("refund", "SP-6", Decimal("3.45")), trace(s))
        self.assertEqual(refunded(s, "K-700"), Decimal("3.45"))

    def test_late_refund_is_a_quarter_of_the_food_rounded_once(self):
        s = rig(order("K-701", [("a", "2.30", 1), ("b", "2.30", 1), ("c", "2.30", 1)], promised="19:30",
                      delivered="19:55"))
        result = ticket(s, "T-1", "K-701")
        # 25% of 6.90 is 1.725, which rounds half up to 1.73. Per item: 0.58 x 3 = 1.74.
        self.assertEqual((result.action, result.rule, result.amount), ("refund", "SP-8", Decimal("1.73")), trace(s))

    def test_very_late_refund_is_half_the_food_and_never_fees_or_tip(self):
        s = rig(order("K-702", [("noodles", "13.80", 1), ("buns", "5.20", 2)], delivery_fee="3.49",
                      service_fee="2.10", tip="3.00", promised="19:00", delivered="19:48"))
        result = ticket(s, "T-1", "K-702")
        self.assertEqual((result.action, result.rule, result.amount), ("refund", "SP-7", Decimal("12.10")), trace(s))

    def test_missing_and_wrong_items_in_one_ticket(self):
        s = rig(order("K-703", [("bao", "4.10", 3), ("tea", "2.75", 1)]))
        result = ticket(s, "T-1", "K-703", missing={"bao": 2}, wrong={"tea": 1})
        # 2 x 4.10 at 100% plus 2.75 at 50%: 9.575, rounded half up.
        self.assertEqual(result.amount, Decimal("9.58"), trace(s))
        self.assertEqual(refunded(s, "K-703"), Decimal("9.58"))

    def test_half_a_cent_rounds_up(self):
        s = rig(order("K-704", [("fries", "4.25", 1), ("bowl", "9.00", 1)]))
        result = ticket(s, "T-1", "K-704", wrong={"fries": 1})
        self.assertEqual(result.amount, Decimal("2.13"), trace(s))  # 2.125: half up, not half to even

    def test_money_is_exact_decimal(self):
        s = rig(order("K-705", [("chai", "4.35", 1), ("bowl", "9.00", 1)]))
        result = ticket(s, "T-1", "K-705", wrong={"chai": 1})
        self.assertIsInstance(result.amount, Decimal)
        self.assertEqual(result.amount, Decimal("2.18"), trace(s))  # as a float, 4.35 / 2 rounds to 2.17


class TestCapPerOrder(unittest.TestCase):
    def test_promo_order_is_capped_at_what_the_customer_paid(self):
        # Paid: 20.00 food + 1.99 + 1.00 + 0.00 tip - 15.00 promo = 7.99
        s = rig(order("K-710", [("cake", "10.00", 2)], delivery_fee="1.99", service_fee="1.00", tip="0.00",
                      promo="15.00"))
        result = ticket(s, "T-1", "K-710", missing={"cake": 2})
        self.assertEqual((result.action, result.amount), ("refund", Decimal("7.99")), trace(s))
        self.assertEqual(refunded(s, "K-710"), Decimal("7.99"))

    def test_refunds_on_one_order_never_add_up_past_what_was_paid(self):
        # Food 24.00, paid 27.00, delivered 50 minutes late.
        s = rig(order("K-711", [("ramen", "14.00", 1), ("gyoza", "6.00", 1), ("tea", "4.00", 1)],
                      delivery_fee="2.00", service_fee="1.00", tip="0.00", promised="19:00", delivered="19:50"))
        first = ticket(s, "T-1", "K-711", wrong={"ramen": 1})
        second = ticket(s, "T-2", "K-711", missing={"gyoza": 1, "tea": 1})
        third = ticket(s, "T-3", "K-711")
        fourth = ticket(s, "T-4", "K-711", never_arrived=True)
        self.assertEqual([first.amount, second.amount, third.amount], [Decimal("7.00"), Decimal("10.00"),
                                                                       Decimal("10.00")], trace(s))
        self.assertEqual((fourth.action, fourth.reason), ("close", "fully_refunded"), trace(s))
        self.assertEqual(len(refunds(s, "K-711")), 3)
        self.assertEqual(refunded(s, "K-711"), Decimal("27.00"))

    def test_never_arrived_after_a_partial_refund_pays_only_what_is_left(self):
        s = rig(order("K-712", [("pizza", "18.00", 1), ("salad", "7.00", 1)], tip="2.00"))   # paid 31.00
        ticket(s, "T-1", "K-712", missing={"salad": 1})
        result = ticket(s, "T-2", "K-712", never_arrived=True)
        self.assertEqual((result.action, result.amount), ("refund", Decimal("24.00")), trace(s))
        self.assertEqual(refunded(s, "K-712"), Decimal("31.00"))

    def test_a_refund_made_from_the_payments_console_counts(self):
        s = rig(order("K-713", [("curry", "16.00", 1)]))   # paid 23.00
        body = {"payment_id": "pay-K-713", "order_id": "K-713", "amount": "20.00", "reference": "agent-console"}
        made = s.network.request("payments", "POST", "/refunds", body, {"Idempotency-Key": "console-1"})
        self.assertEqual(made.status, 201)
        result = ticket(s, "T-1", "K-713", never_arrived=True)
        self.assertEqual((result.action, result.amount), ("refund", Decimal("3.00")), trace(s))
        self.assertEqual(refunded(s, "K-713"), Decimal("23.00"))

    def test_nothing_left_closes_the_ticket(self):
        s = rig(order("K-714", [("curry", "16.00", 1)], promised="19:00", delivered="19:50"))
        ticket(s, "T-1", "K-714", never_arrived=True)
        result = ticket(s, "T-2", "K-714")
        self.assertEqual((result.action, result.reason), ("close", "fully_refunded"), trace(s))
        self.assertEqual(len(refunds(s, "K-714")), 1)


class TestPaymentsCap(unittest.TestCase):
    """Payments owns the money: the cap holds even when a caller asks for too much."""

    def setUp(self):
        self.s = rig(order("K-720", [("tray", "34.00", 1)]))   # paid 41.00

    def post(self, amount: str, key: str):
        body = {"payment_id": "pay-K-720", "order_id": "K-720", "amount": amount, "reference": key}
        return self.s.network.request("payments", "POST", "/refunds", body, {"Idempotency-Key": key})

    def test_payments_refuses_a_refund_beyond_what_is_left(self):
        self.assertEqual(self.post("30.00", "k-1").status, 201)
        second = self.post("15.00", "k-2")
        self.assertEqual((second.status, second.body.get("error")), (422, "exceeds_refundable"))
        self.assertEqual(refunded(self.s, "K-720"), Decimal("30.00"))

    def test_payments_cap_counts_every_earlier_refund(self):
        statuses = [self.post(amount, f"k-{i}").status
                    for i, amount in enumerate(["15.00", "15.00", "15.00", "11.00", "0.01"])]
        self.assertEqual(statuses, [201, 201, 422, 201, 422])
        self.assertEqual(refunded(self.s, "K-720"), Decimal("41.00"))

    def test_a_replay_is_not_counted_twice(self):
        self.assertEqual(self.post("30.00", "k-1").status, 201)
        self.assertEqual(self.post("30.00", "k-1").status, 200)
        self.assertEqual(self.post("11.00", "k-2").status, 201)
        self.assertEqual(refunded(self.s, "K-720"), Decimal("41.00"))


if __name__ == "__main__":
    unittest.main()
