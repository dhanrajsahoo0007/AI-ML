"""Part 1: the double refunds in SUP-2291, and the bug that hides behind the first one."""
import unittest
from decimal import Decimal

from kettle.support import Ticket
from checks.rig import order, refunds, rig, trace

# Paid: 23.00 + 4.25 food, 2.50 delivery, 1.50 service, 4.00 tip = 35.25
WRAPS = order("K-500", [("wrap", "11.50", 2), ("fries", "4.25", 1)], tip="4.00")


class TestLostAnswer(unittest.TestCase):
    def setUp(self):
        self.s = rig(WRAPS)

    def never_arrived(self, ticket_id: str = "T-1"):
        return self.s.support.handle_ticket(Ticket(ticket_id, "K-500", never_arrived=True))

    def test_retry_after_a_lost_answer_refunds_once(self):
        self.s.network.inject("payments", "timeout_after", method="POST", path="/refunds")
        self.never_arrived()
        self.assertEqual(len(refunds(self.s, "K-500")), 1, trace(self.s))

    def test_two_lost_answers_still_refund_once(self):
        self.s.network.inject("payments", "timeout_after", method="POST", path="/refunds", times=2)
        result = self.never_arrived()
        self.assertEqual(len(refunds(self.s, "K-500")), 1, trace(self.s))
        self.assertEqual(result.action, "refund", trace(self.s))

    def test_retry_reports_the_refund_payments_made(self):
        self.s.network.inject("payments", "timeout_after", method="POST", path="/refunds")
        result = self.never_arrived()
        made = refunds(self.s, "K-500")
        self.assertEqual(result.action, "refund", trace(self.s))
        self.assertEqual(result.refund_id, made[0]["refund_id"], trace(self.s))
        self.assertEqual(result.amount, Decimal("35.25"))
        self.assertEqual(self.s.support.refund_status("T-1"), "succeeded")

    def test_same_ticket_sent_twice_is_one_refund_reported_as_paid_both_times(self):
        first = self.never_arrived()
        again = self.never_arrived()
        self.assertEqual(len(refunds(self.s, "K-500")), 1, trace(self.s))
        self.assertEqual((again.action, again.refund_id), ("refund", first.refund_id), trace(self.s))
        self.assertEqual(self.s.support.refund_status("T-1"), "succeeded", trace(self.s))

    def test_payments_unavailable_then_answering_refunds_once(self):
        self.s.network.inject("payments", "unavailable", method="POST", path="/refunds")
        result = self.never_arrived()
        self.assertEqual(result.action, "refund", trace(self.s))
        self.assertEqual(len(refunds(self.s, "K-500")), 1, trace(self.s))

    def test_refund_in_full_is_what_the_customer_paid(self):
        result = self.never_arrived()
        self.assertEqual(result.amount, Decimal("35.25"))
        self.assertEqual([r["amount"] for r in refunds(self.s, "K-500")], [Decimal("35.25")])


if __name__ == "__main__":
    unittest.main()
