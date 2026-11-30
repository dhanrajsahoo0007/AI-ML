import unittest
from decimal import Decimal

from kettle.support import Ticket
from tests.helpers import system, trace


class TestRefunds(unittest.TestCase):
    def test_never_arrived_order_is_refunded_in_full(self):
        s = system()
        result = s.support.handle_ticket(Ticket("SUP-1", "K-10482", never_arrived=True))
        self.assertEqual(result.action, "refund")
        self.assertEqual(result.amount, Decimal("39.84"))
        self.assertEqual([r["amount"] for r in s.payments.refunds_for("K-10482")], [Decimal("39.84")])

    def test_payments_does_not_refund_a_key_twice(self):
        s = system()
        body = {"payment_id": "pay_10482", "order_id": "K-10482", "amount": "5.00", "reference": "SUP-1"}
        first = s.network.request("payments", "POST", "/refunds", body, {"Idempotency-Key": "k-1"})
        again = s.network.request("payments", "POST", "/refunds", body, {"Idempotency-Key": "k-1"})
        self.assertEqual((first.status, again.status), (201, 200))
        self.assertEqual(again.body["refund"]["refund_id"], first.body["refund"]["refund_id"])
        self.assertEqual(len(s.payments.refunds_for("K-10482")), 1)


class TestIncidentSup2291(unittest.TestCase):
    """SUP-2291: the first refund call reaches payments, then its answer is lost and support tries again."""

    def run_incident(self):
        s = system()
        s.network.inject("payments", "timeout_after", method="POST", path="/refunds")
        result = s.support.handle_ticket(Ticket("SUP-2291", "K-10482", never_arrived=True))
        return s, result

    def test_lost_answer_then_retry_refunds_once(self):
        s, _ = self.run_incident()
        self.assertEqual(len(s.payments.refunds_for("K-10482")), 1, trace(s))

    def test_ticket_reports_the_refund_payments_made(self):
        s, result = self.run_incident()
        refunds = s.payments.refunds_for("K-10482")
        self.assertEqual(result.action, "refund", trace(s))
        self.assertEqual(result.refund_id, refunds[0]["refund_id"], trace(s))
        self.assertEqual(s.support.refund_status("SUP-2291"), "succeeded", trace(s))


if __name__ == "__main__":
    unittest.main()
