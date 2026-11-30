import unittest
from decimal import Decimal

from kettle.support import Ticket
from tests.helpers import system, trace


class TestPartialRefunds(unittest.TestCase):
    def test_missing_item_is_refunded_at_its_price(self):
        s = system()
        result = s.support.handle_ticket(Ticket("SUP-10", "K-10484", missing={"LF-AC": 1}))
        self.assertEqual((result.action, result.rule, result.amount), ("refund", "SP-6", Decimal("4.60")), trace(s))
        self.assertEqual([r["amount"] for r in s.payments.refunds_for("K-10484")], [Decimal("4.60")])

    def test_late_order_gets_a_quarter_of_the_food(self):
        s = system()
        result = s.support.handle_ticket(Ticket("SUP-11", "K-10489"))
        self.assertEqual((result.action, result.rule, result.amount), ("refund", "SP-8", Decimal("6.60")), trace(s))


if __name__ == "__main__":
    unittest.main()
